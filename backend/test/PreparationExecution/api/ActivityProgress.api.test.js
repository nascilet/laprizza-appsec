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

const SERVICE_TOKEN = 'activity-progress-test-token';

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

describe('BCK17 - record activity progress and actual resource use', () => {
    let context;
    let app;
    let manager;
    let staff;
    let customer;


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

    async function startedExecution(workItemId = PIZZA, assemblyResourceId = 'employee-1') {
        const response = await start({ workItemId, assemblyResourceId });
        assert.equal(response.status, 201, JSON.stringify(response.body));
        return response.body;
    }

    const event = (execution, activity, body, session = staff) =>
        as(session, 'post', `/preparation-executions/${execution.id}/activities/${activity}/events`, {
            operationId: randomUUID(),
            version: execution.version,
            ...body
        });

    async function recorded(execution, activity, type, body = {}) {
        const response = await event(execution, activity, { type, ...body });
        assert.equal(response.status, 201, JSON.stringify(response.body));
        return response.body;
    }

    describe('AC1 - activity start and end, resource, status and actor', () => {
        test('records assembly then cooking, each with its resource, times, status and actor', async () => {
            await activePlan();
            let execution = await startedExecution();

            execution = await recorded(execution, 'assembly', 'START');
            assert.equal(execution.activities.ASSEMBLY.status, 'IN_PROGRESS');
            assert.equal(execution.activities.ASSEMBLY.resourceId, 'employee-1');
            assert.equal(execution.activities.ASSEMBLY.startedBy, staff.userId);
            assert.equal(execution.version, 1);

            execution = await recorded(execution, 'assembly', 'COMPLETE');
            execution = await recorded(execution, 'cooking', 'START');
            assert.equal(execution.activities.COOKING.resourceId, 'oven-1');
            assert.equal(execution.activities.COOKING.ovenSlot, 2);
            execution = await recorded(execution, 'cooking', 'COMPLETE');

            assert.equal(execution.activities.ASSEMBLY.status, 'COMPLETED');
            assert.equal(execution.activities.COOKING.status, 'COMPLETED');
            assert.ok(new Date(execution.activities.COOKING.startedAt) >= new Date(execution.activities.ASSEMBLY.endedAt));
            assert.equal(execution.events.length, 4);
            assert.equal(execution.version, 4);

            const stored = await as(manager, 'get', `/preparation-executions/${execution.id}`);
            assert.deepEqual(stored.body, execution);
            assert.equal((await pizzaState()).status, 'IN_PROGRESS', 'completing the pizza belongs to BCK18');
        });

        test('cooking cannot start before assembly ends, and an activity cannot end before it starts', async () => {
            await activePlan();
            const execution = await startedExecution();

            const early = await event(execution, 'cooking', { type: 'START' });
            const notStarted = await event(execution, 'assembly', { type: 'COMPLETE' });

            assert.equal(early.status, 409);
            assert.equal(early.body.code, 'DEPENDENCY_NOT_MET');
            assert.equal(notStarted.status, 409);
            assert.equal(notStarted.body.code, 'INVALID_TRANSITION');
        });

        test('an event in the future or before the execution started is refused', async () => {
            await activePlan();
            const execution = await startedExecution();

            const future = await event(execution, 'assembly', { type: 'START', occurredAt: new Date(Date.now() + 60000).toISOString() });
            const before = await event(execution, 'assembly', {
                type: 'START',
                occurredAt: new Date(new Date(execution.startedAt).getTime() - 1000).toISOString()
            });

            for (const response of [future, before]) {
                assert.equal(response.status, 400);
                assert.ok(response.body.details.some((detail) => detail.code === 'CHRONOLOGY_INVALID'));
            }
        });

        test('an assembly employee busy with another pizza cannot start a second one', async () => {
            await activePlan();
            const first = await startedExecution('ORD-000102-02', 'employee-1');
            await recorded(first, 'assembly', 'START');
            const second = await startedExecution(PIZZA, 'employee-1');

            const response = await event(second, 'assembly', { type: 'START' });

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'RESOURCE_IN_USE');
        });

        test('an unknown execution is not found', async () => {
            const response = await event({ id: `EXE-${randomUUID()}`, version: 0 }, 'assembly', { type: 'START' });

            assert.equal(response.status, 404);
        });
    });

    describe('AC2 - linked, idempotent and versioned events', () => {
        test('each event is linked to the execution and its operation identifier', async () => {
            await activePlan();
            const execution = await startedExecution();
            const operationId = randomUUID();

            const after = await recorded(execution, 'assembly', 'START', { operationId });

            assert.deepEqual(
                { operationId: after.events[0].operationId, executionId: after.events[0].executionId, activity: after.events[0].activity, type: after.events[0].type },
                { operationId, executionId: execution.id, activity: 'ASSEMBLY', type: 'START' }
            );
        });

        test('a repeated event returns the recorded result without recording it again', async () => {
            await activePlan();
            const execution = await startedExecution();
            const body = { type: 'START', operationId: randomUUID() };

            const first = await event(execution, 'assembly', body);
            const again = await event(execution, 'assembly', body);

            assert.equal(first.status, 201);
            assert.equal(again.status, 200);
            assert.deepEqual(again.body, first.body);
            assert.equal((await PreparationExecutionModel.findById(execution.id).lean()).events.length, 1);
        });

        test('the same operation identifier with another event is refused', async () => {
            await activePlan();
            const execution = await startedExecution();
            const operationId = randomUUID();
            await recorded(execution, 'assembly', 'START', { operationId });

            const reused = await event(execution, 'assembly', { type: 'COMPLETE', operationId, version: 1 });

            assert.equal(reused.status, 409);
            assert.equal(reused.body.code, 'OPERATION_ID_REUSED');
        });

        test('a stale version is refused and nothing changes', async () => {
            await activePlan();
            const execution = await startedExecution();
            await recorded(execution, 'assembly', 'START');

            const stale = await event(execution, 'assembly', { type: 'COMPLETE' });

            assert.equal(stale.status, 409);
            assert.equal(stale.body.code, 'STALE_VERSION');
            assert.equal((await PreparationExecutionModel.findById(execution.id).lean()).activities.ASSEMBLY.status, 'IN_PROGRESS');
        });

        test('simultaneous copies of one operation record it once', async () => {
            await activePlan();
            const execution = await startedExecution();
            const body = { type: 'START', operationId: randomUUID() };

            const responses = await Promise.all([1, 2, 3].map(() => event(execution, 'assembly', body)));

            assert.deepEqual(responses.map((response) => response.status).sort(), [200, 200, 201], JSON.stringify(responses.map((r) => r.body)));
            assert.equal((await PreparationExecutionModel.findById(execution.id).lean()).events.length, 1);
        });

        test('simultaneous different starts of the same activity record only one', async () => {
            await activePlan();
            const execution = await startedExecution();

            const responses = await Promise.all([1, 2, 3].map(() => event(execution, 'assembly', { type: 'START' })));

            assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409, 409]);
            assert.equal((await PreparationExecutionModel.findById(execution.id).lean()).events.length, 1);
        });
    });

    describe('AC3 - delays and planned-versus-actual differences', () => {
        test('planned and actual values and their differences are recorded, and the plan is not changed', async () => {
            const plan = await activePlan();
            const planBefore = await PreparationPlanModel.findById(plan.id).lean();
            const origin = new Date(plan.result.planOrigin).getTime();
            let execution = await startedExecution();

            execution = await recorded(execution, 'assembly', 'START', { resourceId: 'employee-2', reason: 'Employee 1 is on a break' });
            execution = await recorded(execution, 'assembly', 'COMPLETE');

            const assembly = execution.activities.ASSEMBLY;
            assert.deepEqual(assembly.planned, {
                resourceId: 'employee-1',
                ovenSlot: null,
                startsAt: new Date(origin + 119000).toISOString(),
                endsAt: new Date(origin + 168000).toISOString(),
                durationS: 49
            });
            assert.deepEqual(assembly.departures, [{ field: 'resourceId', planned: 'employee-1', actual: 'employee-2' }]);
            assert.equal(assembly.departureReason, 'Employee 1 is on a break');
            for (const field of ['startDelaySeconds', 'endDelaySeconds', 'actualDurationSeconds', 'durationDifferenceSeconds']) {
                assert.equal(typeof assembly[field], 'number', field);
            }
            assert.deepEqual(await PreparationPlanModel.findById(plan.id).lean(), planBefore);
        });

        test('another resource than the plan without a reason is refused', async () => {
            await activePlan();
            const execution = await startedExecution();

            const response = await event(execution, 'assembly', { type: 'START', resourceId: 'employee-2' });

            assert.equal(response.status, 400);
            assert.ok(response.body.details.some((detail) => detail.code === 'DEPARTURE_REASON_REQUIRED'));
        });
    });

    describe('AC4 - authorised operational reports, including from the viewer', () => {
        test('the viewer in operational mode reports a transition with the server time', async () => {
            await activePlan();
            const execution = await startedExecution();

            const after = await recorded(execution, 'assembly', 'START', { source: 'VIEWER', mode: 'OPERATIONAL' });

            assert.equal(after.events[0].source, 'VIEWER');
            assert.equal(after.events[0].occurredAt, after.events[0].recordedAt);
        });

        test('a viewer report without operational mode, in demonstration mode or with its own time is refused', async () => {
            await activePlan();
            const execution = await startedExecution();

            const bodies = [
                { type: 'START', source: 'VIEWER' },
                { type: 'START', source: 'VIEWER', mode: 'DEMONSTRATION' },
                { type: 'START', source: 'VIEWER', mode: 'OPERATIONAL', occurredAt: new Date().toISOString() }
            ];

            for (const body of bodies) {
                assert.equal((await event(execution, 'assembly', body)).status, 400, JSON.stringify(body));
            }
            assert.equal((await PreparationExecutionModel.findById(execution.id).lean()).events.length, 0);
        });

        test('a guest gets 401 and a customer 403', async () => {
            await activePlan();
            const execution = await startedExecution();

            const guest = await request(app)
                .post(`/api/preparation-executions/${execution.id}/activities/assembly/events`)
                .send({ operationId: randomUUID(), type: 'START', version: 0 });
            const refused = await event(execution, 'assembly', { type: 'START' }, customer);

            assert.equal(guest.status, 401);
            assert.equal(refused.status, 403);
            assert.equal((await PreparationExecutionModel.findById(execution.id).lean()).events.length, 0);
        });

        test('each report is audited with its actor, target and outcome (AA09)', async () => {
            await activePlan();
            const execution = await startedExecution();
            const operationId = randomUUID();

            await recorded(execution, 'assembly', 'START', { operationId });
            const [audited] = await eventually({ action: 'EXECUTION_ACTIVITY_RECORDED', targetId: execution.id });

            assert.equal(audited.outcome, 'SUCCESS');
            assert.equal(audited.userId, staff.userId);
            assert.equal(audited.targetType, 'preparation_execution');
            assert.deepEqual(audited.details, { activity: 'ASSEMBLY', type: 'START', operationId, source: 'STAFF' });
        });
    });
});