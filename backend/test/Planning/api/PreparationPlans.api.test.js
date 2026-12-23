'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../../helpers/fullApp');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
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

const SERVICE_TOKEN = 'preparation-plans-test-token';
const PIZZAS = ['ORD-000101-01', 'ORD-000101-02', 'ORD-000101-03', 'ORD-000102-01', 'ORD-000102-02', 'ORD-000103-01'];

describe('BCK14 - preparation plans API', () => {
    let context;
    let app;
    let manager;
    let staff;

    // What the stand-in planning service answers next.
    const answer = { feasible: true, omit: [] };

    // Stands in for the Prolog service: it reads the captured snapshot and
    // answers with the shared example result, bound to that snapshot's
    // kitchen revision and timing rules.
    const fakePlanningService = {
        async schedule(scheduleRequest) {
            const read = await request(app)
                .get(`/api/planning/schedule-inputs/${scheduleRequest.snapshotId}`)
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);
            const result = structuredClone(EXAMPLE_RESULT);

            return {
                ...result,
                snapshotId: scheduleRequest.snapshotId,
                kitchenConfiguration: read.body.kitchenConfiguration,
                timingRulesVersion: read.body.timingRules.version,
                feasible: answer.feasible,
                activities: result.activities.filter((activity) => !answer.omit.includes(activity.workItemId))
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

    async function propose({ feasible = true, omit = [] } = {}) {
        answer.feasible = feasible;
        answer.omit = omit;
        const response = await as(manager, 'post', '/planning/schedules', {
            algorithm: { id: 'EXHAUSTIVE' },
            computationBudget: { maxMillis: 10000, maxItems: 8 }
        });
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response.body;
    }

    const save = (plan, session = manager) => as(session, 'post', `/preparation-plans/${plan.planId ?? plan.id}/save`, { version: plan.version });
    // BCK15: replacing Active plans needs the confirmed plans and a reason.
    const activate = (plan, session = manager, confirmation = {}) =>
        as(session, 'post', `/preparation-plans/${plan.planId ?? plan.id}/activation`, { version: plan.version, ...confirmation });

    async function savedPlan(options) {
        const response = await save(await propose(options));
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response.body;
    }

    async function activePlan(options, confirmation = {}) {
        const response = await activate(await savedPlan(options), manager, confirmation);
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response.body;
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
    }, { timeout: 120000 });

    after(() => context?.stop());

    beforeEach(async () => {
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
            ...workItems({ orderNumber: 'ORD-000102', confirmedAt, statuses: ['PENDING', 'PENDING'], firstSequence: 4 }),
            ...workItems({ orderNumber: 'ORD-000103', confirmedAt, statuses: ['PENDING'], firstSequence: 6 })
        ]);
    });

    describe('proposal and save', () => {
        test('a requested schedule is stored as a Proposed plan', async () => {
            const proposal = await propose();

            assert.match(proposal.planId, /^PLN-[0-9a-f-]{36}$/);
            assert.equal(proposal.status, 'PROPOSED');
            assert.equal(proposal.version, 0);

            const stored = await as(manager, 'get', `/preparation-plans/${proposal.planId}`);
            assert.equal(stored.status, 200);
            assert.equal(stored.body.status, 'PROPOSED');
            assert.equal(stored.body.snapshotId, proposal.snapshotId);
            assert.deepEqual(stored.body.result, proposal.result);
        });

        test('saving records an immutable version with author, time, snapshot, kitchen revision and algorithm', async () => {
            const plan = await savedPlan();

            assert.equal(plan.status, 'SAVED');
            assert.equal(plan.version, 1);
            assert.ok(plan.savedBy);
            assert.ok(plan.savedAt);
            assert.match(plan.snapshotId, /^PIS-/);
            assert.equal(plan.kitchenConfiguration.code, SEED.code ?? plan.kitchenConfiguration.code);
            assert.ok(Number.isInteger(plan.kitchenConfiguration.revision));
            assert.equal(plan.algorithm.id, 'EXHAUSTIVE');
            assert.equal(plan.expiresAt, null);
            assert.equal(await PlanAllocationModel.countDocuments(), 0, 'a Saved plan allocates no work');
        });

        test('a plan is saved only once, and only with the version that was read', async () => {
            const proposal = await propose();

            const outdated = await as(manager, 'post', `/preparation-plans/${proposal.planId}/save`, { version: 5 });
            assert.equal(outdated.status, 409);
            assert.equal(outdated.body.code, 'STALE_VERSION');

            const first = await save(proposal);
            assert.equal(first.status, 200);

            const again = await save(first.body);
            assert.equal(again.status, 409);
            assert.equal(again.body.code, 'INVALID_TRANSITION');
        });

        test('an infeasible proposal is refused', async () => {
            const response = await save(await propose({ feasible: false }));

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_INFEASIBLE');
        });

        test('a proposal calculated with another kitchen revision is refused as stale', async () => {
            const proposal = await propose();
            await KitchenConfigurationModel.updateOne({ isActive: true }, { $inc: { revision: 1 } });

            const response = await save(proposal);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_STALE');
        });

        test('an expired proposal is refused', async () => {
            const proposal = await propose();
            await PreparationPlanModel.updateOne({ _id: proposal.planId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

            const response = await save(proposal);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_EXPIRED');
        });
    });

    describe('activation', () => {
        test('activating a Saved plan allocates each pizza once and records who activated it', async () => {
            const plan = await activePlan();

            assert.equal(plan.status, 'ACTIVE');
            assert.ok(plan.activatedBy);
            assert.ok(plan.activatedAt);
            assert.deepEqual(plan.supersedes, []);

            const allocations = await PlanAllocationModel.find().lean();
            assert.deepEqual(allocations.map((allocation) => allocation.workItemId).sort(), PIZZAS);
            assert.ok(allocations.every((allocation) => allocation.planId === plan.id && allocation.ovenResourceId && allocation.assemblyResourceId));
        });

        test('only a Saved plan can be activated', async () => {
            const response = await activate(await propose());

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'INVALID_TRANSITION');
        });

        test('a replacement supersedes the Active plan atomically and keeps it for history', async () => {
            const first = await activePlan();
            const second = await activePlan({}, { supersedes: [first.id], reason: 'Forno 2 avariado' });

            assert.deepEqual(second.supersedes, [first.id]);

            const replaced = await as(manager, 'get', `/preparation-plans/${first.id}`);
            assert.equal(replaced.body.status, 'SUPERSEDED');
            assert.equal(replaced.body.supersededBy, second.id);

            const allocations = await PlanAllocationModel.find().lean();
            assert.equal(allocations.length, PIZZAS.length);
            assert.ok(allocations.every((allocation) => allocation.planId === second.id));

            const again = await activate(replaced.body);
            assert.equal(again.status, 409);
            assert.equal(again.body.code, 'INVALID_TRANSITION', 'a Superseded plan is never activated');
        });

        test('a replacement that would leave a pending pizza without allocation is refused', async () => {
            await activePlan();
            const partial = await savedPlan({ omit: ['ORD-000103-01'] });

            const response = await activate(partial);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'ALLOCATION_WOULD_BE_LOST');
            assert.deepEqual(response.body.details, [{ workItemId: 'ORD-000103-01' }]);
            assert.equal((await as(manager, 'get', `/preparation-plans/${partial.id}`)).body.status, 'SAVED');
        });

        test('a plan is stale when one of its pizzas started after the snapshot', async () => {
            const plan = await savedPlan();
            await PizzaWorkItemModel.updateOne({ _id: 'ORD-000102-01' }, { $set: { status: 'IN_PROGRESS', startedAt: new Date() } });

            const response = await activate(plan);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_STALE');
            assert.deepEqual(response.body.details, [{ workItemId: 'ORD-000102-01' }]);
        });

        test('a plan is stale when the timing rules changed', async () => {
            const plan = await savedPlan();
            await PreparationPlanModel.updateOne({ _id: plan.id }, { $set: { 'result.timingRulesVersion': 'TR-OLD' } });

            const response = await activate(plan);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_STALE');
        });

        test('a simulated plan is never activated', async () => {
            const plan = await savedPlan();
            await PreparationPlanModel.updateOne({ _id: plan.id }, { $set: { simulation: true } });

            const response = await activate(plan);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_SIMULATED');
        });

        test('two simultaneous activations leave exactly one Active plan per pizza', async () => {
            const [a, b] = [await savedPlan(), await savedPlan()];

            const responses = await Promise.all([activate(a), activate(b)]);
            const statuses = responses.map((response) => response.status).sort();

            // BCK15: the second activation never confirmed superseding the first,
            // so it is refused whichever order the transactions take.
            assert.deepEqual(statuses, [200, 409], JSON.stringify(responses.map((response) => response.body)));
            assert.ok(['SUPERSESSION_NOT_CONFIRMED', 'ALLOCATION_CONFLICT'].includes(responses.find((r) => r.status === 409).body.code));

            const active = await PreparationPlanModel.find({ status: 'ACTIVE' }).lean();
            assert.equal(active.length, 1);

            const allocations = await PlanAllocationModel.find().lean();
            assert.equal(allocations.length, PIZZAS.length);
            assert.equal(new Set(allocations.map((allocation) => allocation.workItemId)).size, PIZZAS.length);
            assert.ok(allocations.every((allocation) => allocation.planId === active[0]._id));
        });

        test('saving and activating change no pizza of the queue', async () => {
            const before = await PizzaWorkItemModel.find().sort({ _id: 1 }).lean();

            await activePlan();

            assert.deepEqual(await PizzaWorkItemModel.find().sort({ _id: 1 }).lean(), before);
        });
    });

    describe('consultation and access', () => {
        test('Restaurant Staff reads the Active plan with its kitchen revision', async () => {
            const plan = await activePlan();

            const response = await as(staff, 'get', '/preparation-plans/active');

            assert.equal(response.status, 200);
            assert.deepEqual(response.body.map((active) => active.id), [plan.id]);
            assert.deepEqual(response.body[0].kitchenConfiguration, plan.kitchenConfiguration);
            assert.ok(Array.isArray(response.body[0].result.activities));
        });

        test('the Manager lists plans by status, newest first, without the full result', async () => {
            await activePlan();
            await savedPlan();

            const response = await as(manager, 'get', '/preparation-plans?status=SAVED');

            assert.equal(response.status, 200);
            assert.equal(response.body.length, 1);
            assert.equal(response.body[0].status, 'SAVED');
            assert.equal(response.body[0].result, undefined);
        });

        test('only the Manager saves, activates and lists plans', async () => {
            const proposal = await propose();

            assert.equal((await save(proposal, staff)).status, 403);
            assert.equal((await activate(proposal, staff)).status, 403);
            assert.equal((await as(staff, 'get', '/preparation-plans')).status, 403);
            assert.equal((await request(app).get('/api/preparation-plans/active')).status, 401);
        });

        test('an unknown plan returns 404 and a malformed identifier 400', async () => {
            assert.equal((await as(manager, 'get', '/preparation-plans/PLN-00000000-0000-4000-8000-000000000000')).status, 404);
            assert.equal((await as(manager, 'get', '/preparation-plans/plan-1')).status, 400);
        });
    });
});
