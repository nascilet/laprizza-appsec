'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../../helpers/fullApp');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const ClientReference = require('../../../src/domain/order/ClientReference');
const Fulfilment = require('../../../src/domain/order/Fulfilment');
const Order = require('../../../src/domain/order/Order');
const PizzaWorkItem = require('../../../src/domain/order/PizzaWorkItem');
const KitchenConfigurationModel = require('../../../src/infrastructure/database/models/KitchenConfigurationModel');
const KitchenConfigurationRevisionModel = require('../../../src/infrastructure/database/models/KitchenConfigurationRevisionModel');
const OrderModel = require('../../../src/infrastructure/database/models/OrderModel');
const PizzaWorkItemModel = require('../../../src/infrastructure/database/models/PizzaWorkItemModel');
const PlanningInputSnapshotModel = require('../../../src/infrastructure/database/models/PlanningInputSnapshotModel');
const PreparationPlanModel = require('../../../src/infrastructure/database/models/PreparationPlanModel');
const PlanAllocationModel = require('../../../src/infrastructure/database/models/PlanAllocationModel');
const PreparationExecutionModel = require('../../../src/infrastructure/database/models/PreparationExecutionModel');
const SecurityEventModel = require('../../../src/infrastructure/database/models/SecurityEventModel');
const MongoOrderRepository = require('../../../src/infrastructure/database/repositories/MongoOrderRepository');
const MongoPizzaWorkItemRepository = require('../../../src/infrastructure/database/repositories/MongoPizzaWorkItemRepository');
const { ROLES } = require('../../../src/domain/user/Role');

const SEED = require('../../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json');
const { result: EXAMPLE_RESULT } = require('../../../../docs/contracts/preparation-planning-v1.example.json');

const SERVICE_TOKEN = 'preparation-executions-test-token';

const PIZZA = 'ORD-000101-01';

function pizza() {
    return {
        kind: 'PREDEFINED',
        sourceProductId: 'margherita',
        name: 'Margherita',
        pizzaSizeCode: 'MEDIUM',
        sizeName: 'Medium',
        doughUnits: 2,
        components: [
            { productId: 'dough', name: 'Dough', pizzaComponentTypeCode: 'BASE_DOUGH', stockUnitsConsumed: 2, isAggregate: true, unitPrice: 5 },
            { productId: 'mozzarella', name: 'Mozzarella', pizzaComponentTypeCode: 'CHEESE', stockUnitsConsumed: 100, unitPrice: 1.5 }
        ]
    };
}

async function confirmOrders() {
    const orders = [['ORD-000101', 3, 1], ['ORD-000102', 2, 4], ['ORD-000103', 1, 6]];

    for (const [orderNumber, quantity, firstSequence] of orders) {
        const order = Order.confirm({
            id: randomUUID(),
            orderNumber,
            client: ClientReference.account({ customerNumber: 'CUS-000001', userId: 'user-1' }),
            fulfilment: Fulfilment.nonTable(),
            items: [{ lineNo: 1, quantity, pizza: pizza() }],
            submission: { scope: 'ACCOUNT:CUS-000001', key: `key-${orderNumber}`, fingerprint: 'b'.repeat(64) },
            confirmedAt: new Date(Date.now() - 120000)
        });

        await new MongoOrderRepository().insert(order);
        await new MongoPizzaWorkItemRepository().insertMany(PizzaWorkItem.fromOrder(order, firstSequence));
    }
}

describe('BCK16 - start a preparation execution', () => {
    let context;
    let app;
    let manager;
    let staff;
    let customer;

    // Stands in for the Prolog service: the example result, bound to the
    // captured snapshot and planned from now.
    const fakePlanningService = {
        async schedule(scheduleRequest) {
            const read = await request(app)
                .get(`/api/planning/schedule-inputs/${scheduleRequest.snapshotId}`)
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);

            return {
                ...structuredClone(EXAMPLE_RESULT),
                snapshotId: scheduleRequest.snapshotId,
                planOrigin: new Date().toISOString(),
                kitchenConfiguration: read.body.kitchenConfiguration,
                timingRulesVersion: read.body.timingRules.version
            };
        }
    };

    async function openSession(roles) {
        const user = await createLocalUser({ roles });
        const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
        const cookie = cookieFrom(login, 'laprizza_session');
        const csrf = (await request(app).get('/api/auth/csrf').set('Cookie', cookie)).body.csrfToken;

        return { cookie, csrf, userId: String(user._id) };
    }

    const as = (session, method, path, body) => {
        const pending = request(app)[method](`/api${path}`).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf);
        return body === undefined ? pending : pending.send(body);
    };

    const start = (body, session = staff) => as(session, 'post', '/preparation-executions', body);

    async function savedPlan() {
        const proposal = await as(manager, 'post', '/planning/schedules', {
            algorithm: { id: 'EXHAUSTIVE' },
            computationBudget: { maxMillis: 10000, maxItems: 8 }
        });
        assert.equal(proposal.status, 200, JSON.stringify(proposal.body));

        const saved = await as(manager, 'post', `/preparation-plans/${proposal.body.planId}/save`, { version: proposal.body.version });
        assert.equal(saved.status, 200, JSON.stringify(saved.body));
        return saved.body;
    }

    async function activePlan() {
        const plan = await savedPlan();
        const activated = await as(manager, 'post', `/preparation-plans/${plan.id}/activation`, { version: plan.version });
        assert.equal(activated.status, 200, JSON.stringify(activated.body));
        return activated.body;
    }

    const pizzaState = async (id = PIZZA) => PizzaWorkItemModel.findById(id).lean();

    async function eventually(query) {
        for (let attempt = 0; attempt < 50; attempt += 1) {
            const found = await SecurityEventModel.find(query).lean();
            if (found.length > 0) return found;
            await new Promise((resolve) => setTimeout(resolve, 40));
        }
        return assert.fail(`No security event matched ${JSON.stringify(query)}`);
    }

    before(async () => {
        context = await startFullApp({
            env: { BACKEND_SERVICE_TOKEN: SERVICE_TOKEN },
            overrides: { planningService: fakePlanningService }
        });
        app = context.app;
        await bootstrapPreparationTimingRules();

        manager = await openSession([ROLES.MANAGER]);
        staff = await openSession([ROLES.STAFF]);
        customer = await openSession([ROLES.CUSTOMER]);
    }, { timeout: 120000 });

    after(() => context?.stop());

    beforeEach(async () => {
        await Promise.all([
            KitchenConfigurationModel.deleteMany({}),
            KitchenConfigurationRevisionModel.deleteMany({}),
            OrderModel.deleteMany({}),
            PizzaWorkItemModel.deleteMany({}),
            PlanningInputSnapshotModel.deleteMany({}),
            PreparationPlanModel.deleteMany({}),
            PlanAllocationModel.deleteMany({}),
            PreparationExecutionModel.deleteMany({}),
            SecurityEventModel.deleteMany({})
        ]);

        const imported = await as(manager, 'post', '/kitchen-configurations/import', { content: structuredClone(SEED) });
        assert.equal(imported.status, 201, JSON.stringify(imported.body));
        assert.equal((await as(manager, 'patch', `/kitchen-configurations/${imported.body.code}/activate`)).status, 200);

        await confirmOrders();
    });

    describe('AC1 and AC3 - execution record', () => {
        test('starting a pending pizza of the Active plan records who, when, the plan version and the resources', async () => {
            const plan = await activePlan();
            const before = Date.now();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });

            assert.equal(response.status, 201, JSON.stringify(response.body));
            const execution = response.body;
            assert.match(execution.id, /^EXE-[0-9a-f-]{36}$/);
            assert.equal(execution.workItemId, PIZZA);
            assert.equal(execution.orderNumber, 'ORD-000101');
            assert.equal(execution.plan.planId, plan.id);
            assert.equal(execution.plan.version, plan.version);
            assert.deepEqual(execution.plan.kitchenConfiguration, plan.kitchenConfiguration);
            assert.equal(execution.startedBy, staff.userId);
            assert.ok(new Date(execution.startedAt).getTime() >= before);
            assert.equal(execution.status, 'IN_PROGRESS');
            assert.deepEqual(execution.actual, { assemblyResourceId: 'employee-1', ovenResourceId: 'oven-1', ovenSlot: 2 });
            assert.deepEqual(execution.departures, []);
            assert.equal(typeof execution.startDelaySeconds, 'number');

            const stored = await as(manager, 'get', `/preparation-executions/${execution.id}`);
            assert.equal(stored.status, 200);
            assert.deepEqual(stored.body, execution);
        });

        test('the pizza and its order go In Progress in the same operation', async () => {
            await activePlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });

            assert.equal(response.status, 201);
            const pizzaNow = await pizzaState();
            assert.equal(pizzaNow.status, 'IN_PROGRESS');
            assert.equal(new Date(pizzaNow.startedAt).toISOString(), response.body.startedAt);
            assert.equal((await OrderModel.findOne({ orderNumber: 'ORD-000101' }).lean()).status, 'IN_PREPARATION');
            assert.equal((await pizzaState('ORD-000101-02')).status, 'PENDING', 'other pizzas are not started');
        });

        test('the saved plan is never changed', async () => {
            const plan = await activePlan();
            const planBefore = await PreparationPlanModel.findById(plan.id).lean();

            await start({ workItemId: PIZZA, assemblyResourceId: 'employee-2', reason: 'Employee 1 is on a break' });

            assert.deepEqual(await PreparationPlanModel.findById(plan.id).lean(), planBefore);
        });
    });

    describe('AC2 - only eligible pending work, one execution per pizza', () => {
        test('a pizza without an Active plan cannot start', async () => {
            await savedPlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'NO_ACTIVE_PLAN');
            assert.equal((await pizzaState()).status, 'PENDING');
            assert.equal(await PreparationExecutionModel.countDocuments(), 0);
        });

        test('a pizza that does not exist is not found', async () => {
            await activePlan();

            const response = await start({ workItemId: 'ORD-000999-01', assemblyResourceId: 'employee-1' });

            assert.equal(response.status, 404);
        });

        test('a pizza already in progress cannot start again', async () => {
            await activePlan();
            assert.equal((await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' })).status, 201);

            const again = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });

            assert.equal(again.status, 409);
            assert.equal(again.body.code, 'EXECUTION_ALREADY_ACTIVE');
            assert.equal(await PreparationExecutionModel.countDocuments({ workItemId: PIZZA }), 1);
        });

        test('a completed pizza cannot start', async () => {
            await activePlan();
            await PizzaWorkItemModel.updateOne({ _id: PIZZA }, { $set: { status: 'COMPLETED', startedAt: new Date(), completedAt: new Date() } });

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'WORK_NOT_ELIGIBLE');
        });

        test('simultaneous starts of the same pizza create exactly one execution', async () => {
            await activePlan();

            const responses = await Promise.all([1, 2, 3].map(() => start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' })));

            assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409, 409]);
            responses.filter((response) => response.status === 409)
                .forEach((response) => assert.equal(response.body.code, 'EXECUTION_ALREADY_ACTIVE'));
            assert.equal(await PreparationExecutionModel.countDocuments({ workItemId: PIZZA }), 1);
        });

        test('execution requires the kitchen revision of the Active plan (BCK14 AC5)', async () => {
            await activePlan();
            await KitchenConfigurationModel.updateOne({ isActive: true }, { $inc: { revision: 1 } });

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_STALE');
            assert.equal((await pizzaState()).status, 'PENDING');
        });
    });

    describe('AC3 - departures from the saved plan', () => {
        test('another assembly employee without a reason is refused and nothing changes', async () => {
            await activePlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-2' });

            assert.equal(response.status, 400);
            assert.ok(response.body.details.some((detail) => detail.code === 'DEPARTURE_REASON_REQUIRED'));
            assert.deepEqual(
                response.body.details.filter((detail) => detail.code === 'PLAN_DEPARTURE').map((detail) => detail.field),
                ['assemblyResourceId']
            );
            assert.equal((await pizzaState()).status, 'PENDING');
            assert.equal(await PreparationExecutionModel.countDocuments(), 0);
        });

        test('with a reason, the departure is flagged and kept with the execution', async () => {
            await activePlan();

            const response = await start({
                workItemId: PIZZA,
                assemblyResourceId: 'employee-2',
                ovenResourceId: 'oven-2',
                ovenSlot: 1,
                reason: 'Employee 1 is on a break and oven 1 is full'
            });

            assert.equal(response.status, 201, JSON.stringify(response.body));
            assert.deepEqual(response.body.departures, [
                { field: 'assemblyResourceId', planned: 'employee-1', actual: 'employee-2' },
                { field: 'ovenResourceId', planned: 'oven-1', actual: 'oven-2' },
                { field: 'ovenSlot', planned: 2, actual: 1 }
            ]);
            assert.equal(response.body.departureReason, 'Employee 1 is on a break and oven 1 is full');
        });

        test('a resource that is not in the active kitchen is refused', async () => {
            await activePlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-9', reason: 'New employee' });

            assert.equal(response.status, 400);
            assert.ok(response.body.details.some((detail) => detail.code === 'RESOURCE_INVALID'));
        });

        test('an oven without its slot is refused by the validator', async () => {
            await activePlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1', ovenResourceId: 'oven-2' });

            assert.equal(response.status, 400);
        });
    });

    describe('AC4 - only an authenticated operational action starts execution', () => {
        test('reading the Active plan, the queue and the kitchen for the viewer or a replay starts nothing', async () => {
            const plan = await activePlan();
            const { code, revision } = plan.kitchenConfiguration;

            assert.equal((await as(staff, 'get', '/preparation-plans/active')).status, 200);
            assert.equal((await as(staff, 'get', '/preparation-queue/items?groups=open')).status, 200);
            assert.equal((await as(staff, 'get', `/kitchen-configurations/${code}/revisions/${revision}`)).status, 200);

            assert.equal(await PreparationExecutionModel.countDocuments(), 0);
            assert.equal(await PizzaWorkItemModel.countDocuments({ status: { $ne: 'PENDING' } }), 0);
        });

        test('a guest gets 401 and a customer 403', async () => {
            await activePlan();

            const guest = await request(app).post('/api/preparation-executions').send({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });
            const refused = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' }, customer);

            assert.equal(guest.status, 401);
            assert.equal(refused.status, 403);
            assert.equal(await PreparationExecutionModel.countDocuments(), 0);
        });

        test('the Manager may also start an execution', async () => {
            await activePlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' }, manager);

            assert.equal(response.status, 201);
            assert.equal(response.body.startedBy, manager.userId);
        });

        test('the start is audited with its actor, target and outcome (AA09)', async () => {
            const plan = await activePlan();

            const response = await start({ workItemId: PIZZA, assemblyResourceId: 'employee-1' });
            const [event] = await eventually({ action: 'EXECUTION_STARTED', targetId: response.body.id });

            assert.equal(event.outcome, 'SUCCESS');
            assert.equal(event.userId, staff.userId);
            assert.equal(event.targetType, 'preparation_execution');
            assert.equal(event.details.workItemId, PIZZA);
            assert.equal(event.details.planId, plan.id);
        });
    });
});