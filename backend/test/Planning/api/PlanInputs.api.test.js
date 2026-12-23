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
const KitchenConfigurationModel = require('../../../src/infrastructure/database/models/KitchenConfigurationModel');
const KitchenConfigurationRevisionModel = require('../../../src/infrastructure/database/models/KitchenConfigurationRevisionModel');
const PizzaWorkItemModel = require('../../../src/infrastructure/database/models/PizzaWorkItemModel');
const PlanningInputSnapshotModel = require('../../../src/infrastructure/database/models/PlanningInputSnapshotModel');
const PreparationPlanModel = require('../../../src/infrastructure/database/models/PreparationPlanModel');
const PlanAllocationModel = require('../../../src/infrastructure/database/models/PlanAllocationModel');
const MongoPizzaWorkItemRepository = require('../../../src/infrastructure/database/repositories/MongoPizzaWorkItemRepository');
const { ROLES } = require('../../../src/domain/user/Role');
const { workItems } = require('../helpers/preparationQueue');

const SEED = require('../../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json');
const { result: EXAMPLE_RESULT } = require('../../../../docs/contracts/preparation-planning-v1.example.json');

const SERVICE_TOKEN = 'plan-inputs-test-token';
const ALGORITHM = { algorithm: { id: 'EXHAUSTIVE' }, computationBudget: { maxMillis: 10000, maxItems: 8 } };

// WEB11 (ADR-0036): the Manager reads the input snapshot of a plan with a
// session, never with the planning service token.
describe('WEB11 - plan inputs API', () => {
    let context;
    let app;
    let manager;
    let staff;
    let serviceRead;
    let margheritaId;

    // Stands in for the Prolog service: it reads the snapshot with the
    // service token and answers with the shared example result.
    const fakePlanningService = {
        async schedule(scheduleRequest) {
            const read = await request(app)
                .get(`/api/planning/schedule-inputs/${scheduleRequest.snapshotId}`)
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);
            serviceRead = read.body;

            return {
                ...structuredClone(EXAMPLE_RESULT),
                snapshotId: scheduleRequest.snapshotId,
                simulation: read.body.simulation,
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

        return { cookie, csrf };
    }

    const as = (session, method, path, body) => {
        const pending = request(app)[method](`/api${path}`).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf);
        return body === undefined ? pending : pending.send(body);
    };

    async function proposal(body = ALGORITHM) {
        const response = await as(manager, 'post', '/planning/schedules', body);
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response.body;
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
        serviceRead = null;
        await Promise.all([
            KitchenConfigurationModel.deleteMany({}),
            KitchenConfigurationRevisionModel.deleteMany({}),
            PizzaWorkItemModel.deleteMany({}),
            PlanningInputSnapshotModel.deleteMany({}),
            PreparationPlanModel.deleteMany({}),
            PlanAllocationModel.deleteMany({})
        ]);

        const imported = await as(manager, 'post', '/kitchen-configurations/import', { content: structuredClone(SEED) });
        assert.equal(imported.status, 201, JSON.stringify(imported.body));
        assert.equal((await as(manager, 'patch', `/kitchen-configurations/${imported.body.code}/activate`)).status, 200);

        const confirmedAt = new Date(Date.now() - 120000);
        await new MongoPizzaWorkItemRepository().insertMany([
            ...workItems({ orderNumber: 'ORD-000101', confirmedAt, statuses: ['PENDING', 'PENDING', 'PENDING'] }),
            ...workItems({ orderNumber: 'ORD-000102', confirmedAt, statuses: ['PENDING', 'PENDING'], firstSequence: 4 })
        ]);
    });

    test('returns to the Manager the same snapshot the planning service read', async () => {
        const plan = await proposal();

        const response = await as(manager, 'get', `/preparation-plans/${plan.planId}/inputs`);

        assert.equal(response.status, 200, JSON.stringify(response.body));
        assert.deepEqual(response.body, serviceRead);
        assert.equal(response.body.snapshotId, plan.result.snapshotId);
        assert.equal(response.body.contractVersion, 'laprizza.preparation-planning/v1');
        assert.ok(response.body.planOrigin);
        assert.ok(response.body.resources.length > 0);
        assert.deepEqual(
            response.body.groups.map((group) => group.groupId).sort(),
            ['ORD-000101', 'ORD-000102']
        );
    });

    test('keeps the simulation status and the synthetic pizzas of a simulated plan', async () => {
        const plan = await proposal({
            ...ALGORITHM,
            simulatedPizzas: [{ kind: 'PREDEFINED', productId: margheritaId, pizzaSizeCode: 'MEDIUM' }]
        });

        const response = await as(manager, 'get', `/preparation-plans/${plan.planId}/inputs`);

        assert.equal(response.status, 200);
        assert.equal(response.body.simulation, true);
        assert.equal(plan.result.simulation, true);
        assert.ok(response.body.groups.some((group) => group.simulation === true));
    });

    test('Restaurant Staff cannot read plan inputs', async () => {
        const plan = await proposal();

        const response = await as(staff, 'get', `/preparation-plans/${plan.planId}/inputs`);

        assert.equal(response.status, 403);
    });

    test('an unknown plan gives 404 and an invalid id gives 400', async () => {
        const unknown = await as(manager, 'get', '/preparation-plans/PLN-00000000-0000-4000-8000-000000000000/inputs');
        const invalid = await as(manager, 'get', '/preparation-plans/not-a-plan/inputs');

        assert.equal(unknown.status, 404);
        assert.equal(invalid.status, 400);
    });

    test('without a session the request is refused', async () => {
        const plan = await proposal();

        const response = await request(app).get(`/api/preparation-plans/${plan.planId}/inputs`);

        assert.equal(response.status, 401);
    });
});
