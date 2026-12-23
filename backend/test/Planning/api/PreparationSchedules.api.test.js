'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../../helpers/fullApp');
const bootstrapPizzaComponentTypes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const bootstrapProductCategories = require('../../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapProducts = require('../../../src/infrastructure/bootstrap/bootstrapProducts');
const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const OrderModel = require('../../../src/infrastructure/database/models/OrderModel');
const KitchenConfigurationModel = require('../../../src/infrastructure/database/models/KitchenConfigurationModel');
const KitchenConfigurationRevisionModel = require('../../../src/infrastructure/database/models/KitchenConfigurationRevisionModel');
const PizzaWorkItemModel = require('../../../src/infrastructure/database/models/PizzaWorkItemModel');
const PlanningInputSnapshotModel = require('../../../src/infrastructure/database/models/PlanningInputSnapshotModel');
const MongoPizzaWorkItemRepository = require('../../../src/infrastructure/database/repositories/MongoPizzaWorkItemRepository');
const { planningInputSnapshotProblems } = require('../../../src/infrastructure/planning/planningContract');
const { ROLES } = require('../../../src/domain/user/Role');
const { workItems } = require('../helpers/preparationQueue');

const SEED = require('../../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json');
const { result: EXAMPLE_RESULT } = require('../../../../docs/contracts/preparation-planning-v1.example.json');
const { result: REVISED_RESULT } = require('../../../../docs/user-stories/AI/AI08/verification/scenario-new-order-oven-fault.json');

const SERVICE_TOKEN = 'preparation-schedules-test-token';

describe('AI07 - proposed pizza schedules API', () => {
    let context;
    let app;
    let manager;
    let staff;
    let margheritaId;
    const planningCalls = [];

    // Stands in for the Prolog service: it reads the snapshot through the
    // planning-service endpoint (pull model) and answers with a result.
    const fakePlanningService = {
        async schedule(scheduleRequest) {
            const read = await request(app)
                .get(`/api/planning/schedule-inputs/${scheduleRequest.snapshotId}`)
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);

            planningCalls.push({ request: scheduleRequest, readStatus: read.status, snapshot: read.body });

            const answer = scheduleRequest.baseline ? REVISED_RESULT : EXAMPLE_RESULT;

            return { ...structuredClone(answer), snapshotId: scheduleRequest.snapshotId };
        }
    };

    async function openSession(roles) {
        const user = await createLocalUser({ roles });
        const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
        const cookie = cookieFrom(login, 'laprizza_session');
        const csrf = (await request(app).get('/api/auth/csrf').set('Cookie', cookie)).body.csrfToken;

        return { cookie, csrf };
    }

    const as = (session, method, path, body) => {
        const pending = request(app)[method](`/api${path}`).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf);
        return body === undefined ? pending : pending.send(body);
    };

    async function activeKitchen() {
        const imported = await as(manager, 'post', '/kitchen-configurations/import', { content: structuredClone(SEED) });
        assert.equal(imported.status, 201, JSON.stringify(imported.body));
        const activated = await as(manager, 'patch', `/kitchen-configurations/${imported.body.code}/activate`);
        assert.equal(activated.status, 200, JSON.stringify(activated.body));
    }

    before(async () => {
        context = await startFullApp({
            env: { BACKEND_SERVICE_TOKEN: SERVICE_TOKEN },
            overrides: { planningService: fakePlanningService }
        });
        app = context.app;
        await bootstrapProductCategories();
        await bootstrapAllergens();
        await bootstrapPizzaSizes();
        await bootstrapPizzaComponentTypes();
        await bootstrapProducts();
        await bootstrapPreparationTimingRules();
        margheritaId = (await ProductModel.findOne({ name: 'Margherita' }).lean())._id;

        manager = await openSession([ROLES.MANAGER]);
        staff = await openSession([ROLES.STAFF]);
    }, { timeout: 120000 });

    after(() => context?.stop());

    beforeEach(async () => {
        planningCalls.length = 0;
        await Promise.all([
            KitchenConfigurationModel.deleteMany({}),
            KitchenConfigurationRevisionModel.deleteMany({}),
            PizzaWorkItemModel.deleteMany({}),
            PlanningInputSnapshotModel.deleteMany({})
        ]);
        await activeKitchen();
        await new MongoPizzaWorkItemRepository().insertMany([
            ...workItems({ orderNumber: 'ORD-000101', markerCode: 'M07', confirmedAt: new Date(Date.now() - 120000), statuses: ['PENDING', 'PENDING'] }),
            ...workItems({ orderNumber: 'ORD-000102', confirmedAt: new Date(Date.now() - 60000), statuses: ['PENDING'], firstSequence: 3 })
        ]);
    });

    const schedule = (session, body) => as(session, 'post', '/planning/schedules', body);

    test('a Manager receives a Proposed schedule for a captured snapshot', async () => {
        const response = await schedule(manager, {
            algorithm: { id: 'EXHAUSTIVE' },
            computationBudget: { maxMillis: 10000, maxItems: 8 }
        });

        assert.equal(response.status, 200, JSON.stringify(response.body));
        assert.equal(response.body.status, 'PROPOSED');
        assert.match(response.body.snapshotId, /^PIS-[0-9a-f-]{36}$/);
        assert.equal(response.body.result.snapshotId, response.body.snapshotId);

        const [call] = planningCalls;
        assert.deepEqual(call.request, {
            contractVersion: 'laprizza.preparation-planning/v1',
            snapshotId: response.body.snapshotId,
            algorithm: { id: 'EXHAUSTIVE', parameters: {} },
            computationBudget: { maxMillis: 10000, maxItems: 8 }
        });
        assert.equal(call.readStatus, 200);
    });

    test('the planning service reads one snapshot with the complete groups and no personal data', async () => {
        await schedule(manager, { algorithm: { id: 'BASELINE' } });

        const { snapshot } = planningCalls[0];
        assert.deepEqual(planningInputSnapshotProblems(snapshot), []);
        assert.deepEqual(snapshot.groups.map(g => [g.groupId, g.workItems.length]), [['ORD-000101', 2], ['ORD-000102', 1]]);
        assert.equal(snapshot.groups[0].markerCode, 'M07');
        assert.equal(snapshot.groups[1].kind, 'NON_TABLE');
        assert.equal(snapshot.kitchenConfiguration.code, SEED.id);
        assert.deepEqual(snapshot.resources.map(r => r.id), ['employee-1', 'employee-2', 'oven-1', 'oven-2']);
        assert.equal(snapshot.timingRules.version, 'TR-001');
        assert.equal(snapshot.horizon.toOffsetS, 3600);

        const text = JSON.stringify(snapshot);
        for (const forbidden of ['orderId', 'email', 'customer', 'unitPrice', 'allergen']) {
            assert.equal(text.includes(forbidden), false, forbidden);
        }
    });

    test('requesting a schedule changes no pizza of the queue', async () => {
        const before = await PizzaWorkItemModel.find().sort({ _id: 1 }).lean();

        await schedule(manager, { algorithm: { id: 'BASELINE' } });

        assert.deepEqual(await PizzaWorkItemModel.find().sort({ _id: 1 }).lean(), before);
        assert.equal(await PlanningInputSnapshotModel.countDocuments(), 1);
    });

    test('the exhaustive search requires a computation budget', async () => {
        const response = await schedule(manager, { algorithm: { id: 'EXHAUSTIVE' } });

        assert.equal(response.status, 400);
        assert.equal(planningCalls.length, 0);
    });

    test('only Managers can request schedules', async () => {
        assert.equal((await schedule(staff, { algorithm: { id: 'BASELINE' } })).status, 403);
        assert.equal((await request(app).post('/api/planning/schedules').send({ algorithm: { id: 'BASELINE' } })).status, 401);
    });

    test('a kitchen without employees or ovens cannot be planned', async () => {
        const content = structuredClone(SEED);
        content.operationalResources = content.operationalResources.filter(r => r.type !== 'OVEN');
        const updated = await as(manager, 'put', `/kitchen-configurations/${SEED.id}`, { name: SEED.name, content });
        assert.equal(updated.status, 200, JSON.stringify(updated.body));

        const response = await schedule(manager, { algorithm: { id: 'BASELINE' } });

        assert.equal(response.status, 409);
        assert.equal(response.body.code, 'KITCHEN_RESOURCE_MISSING');
    });

    test('snapshots are only served to the planning service', async () => {
        await schedule(manager, { algorithm: { id: 'BASELINE' } });
        const { snapshotId } = planningCalls[0].request;

        assert.equal((await request(app).get(`/api/planning/schedule-inputs/${snapshotId}`)).status, 401);
        assert.equal((await as(manager, 'get', `/planning/schedule-inputs/${snapshotId}`)).status, 401);

        const unknown = await request(app)
            .get('/api/planning/schedule-inputs/PIS-00000000-0000-0000-0000-000000000000')
            .set('Authorization', `Bearer ${SERVICE_TOKEN}`);
        assert.equal(unknown.status, 404);
    });

    // AI08: revising the previous plan, with a simulated special pizza.
    test('a Manager revises the previous plan with a simulated special pizza', async () => {
        const first = await schedule(manager, { algorithm: { id: 'BASELINE' } });
        const baseline = first.body.result;
        const pizzasBefore = await PizzaWorkItemModel.countDocuments();

        const response = await schedule(manager, {
            algorithm: { id: 'BASELINE' },
            baseline,
            simulatedPizzas: [{ kind: 'PREDEFINED', productId: margheritaId, pizzaSizeCode: 'MEDIUM' }]
        });

        assert.equal(response.status, 200, JSON.stringify(response.body));
        assert.equal(response.body.status, 'PROPOSED');
        assert.equal(response.body.simulation, true);
        assert.equal(response.body.baselineSnapshotId, first.body.snapshotId);
        assert.ok(response.body.result.revision);

        const { request: sent, snapshot } = planningCalls[1];
        assert.deepEqual(sent.baseline, baseline);
        assert.deepEqual(planningInputSnapshotProblems(snapshot), []);
        assert.equal(snapshot.simulation, true);
        const special = snapshot.groups.find(group => group.kind === 'SYNTHETIC');
        assert.match(special.groupId, /^SIM-/);
        assert.equal(special.workItems[0].pizza.kind, 'SPECIAL');
        assert.ok(special.workItems[0].pizza.doughUnits >= 1);

        // A simulation creates no order, no pizza of the queue and no marker.
        assert.equal(await PizzaWorkItemModel.countDocuments(), pizzasBefore);
        assert.equal(await OrderModel.countDocuments(), 0);
    });

    test('a previous plan from an unknown snapshot is rejected', async () => {
        const response = await schedule(manager, {
            algorithm: { id: 'BASELINE' },
            baseline: { ...structuredClone(EXAMPLE_RESULT), snapshotId: 'PIS-00000000-0000-0000-0000-000000000000' }
        });

        assert.equal(response.status, 400);
        assert.equal(response.body.details[0].code, 'BASELINE_SNAPSHOT_UNKNOWN');
        assert.equal(planningCalls.length, 0);
    });

    test('a special pizza that is not a valid pizza is rejected', async () => {
        const response = await schedule(manager, {
            algorithm: { id: 'BASELINE' },
            simulatedPizzas: [{ kind: 'DRINK', productId: margheritaId, pizzaSizeCode: 'MEDIUM' }]
        });

        assert.equal(response.status, 400);
        assert.equal(response.body.details[0].code, 'ITEM_NOT_PIZZA');
        assert.equal(planningCalls.length, 0);
    });
});
