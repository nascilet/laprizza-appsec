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

const SERVICE_TOKEN = 'plan-amendments-test-token';
const PIZZAS = ['ORD-000101-01', 'ORD-000101-02', 'ORD-000101-03', 'ORD-000102-01', 'ORD-000102-02', 'ORD-000103-01'];
const REASON = 'Forno 2 avariado';

describe('BCK15 - plan amendments and missing work API', () => {
    let context;
    let app;
    let manager;
    let staff;

    // What the stand-in planning service answers next, and what it received.
    const answer = { omit: [], ovenFor: {} };
    const requests = [];

    // Stands in for the Prolog service: it reads the snapshot and answers
    // with the shared example result. With a baseline (AI08) it adds the
    // revision section; ovenFor moves the cooking of a pizza to another oven.
    const fakePlanningService = {
        async schedule(scheduleRequest) {
            requests.push(scheduleRequest);
            const read = await request(app)
                .get(`/api/planning/schedule-inputs/${scheduleRequest.snapshotId}`)
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);
            const result = structuredClone(EXAMPLE_RESULT);

            return {
                ...result,
                snapshotId: scheduleRequest.snapshotId,
                kitchenConfiguration: read.body.kitchenConfiguration,
                timingRulesVersion: read.body.timingRules.version,
                activities: result.activities
                    .filter((activity) => !answer.omit.includes(activity.workItemId))
                    .map((activity) => (activity.activity === 'COOKING' && answer.ovenFor[activity.workItemId]
                        ? { ...activity, resourceId: answer.ovenFor[activity.workItemId] }
                        : activity)),
                ...(scheduleRequest.baseline
                    ? { revision: { baselineSnapshotId: scheduleRequest.baseline.snapshotId, comparedGroups: [] } }
                    : {})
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

    const ALGORITHM = { algorithm: { id: 'EXHAUSTIVE' }, computationBudget: { maxMillis: 10000, maxItems: 8 } };

    function answerWith({ omit = [], ovenFor = {} } = {}) {
        answer.omit = omit;
        answer.ovenFor = ovenFor;
    }

    async function saveProposal(proposal) {
        const saved = await as(manager, 'post', `/preparation-plans/${proposal.planId}/save`, { version: proposal.version });
        assert.equal(saved.status, 200, JSON.stringify(saved.body));
        return saved.body;
    }

    async function savedPlan(options) {
        answerWith(options);
        const proposal = await as(manager, 'post', '/planning/schedules', ALGORITHM);
        assert.equal(proposal.status, 200, JSON.stringify(proposal.body));
        return saveProposal(proposal.body);
    }

    async function savedRevision(activeId, options) {
        answerWith(options);
        const proposal = await as(manager, 'post', `/preparation-plans/${activeId}/revisions`, ALGORITHM);
        assert.equal(proposal.status, 200, JSON.stringify(proposal.body));
        return saveProposal(proposal.body);
    }

    const activate = (plan, confirmation = {}, session = manager) =>
        as(session, 'post', `/preparation-plans/${plan.id}/activation`, { version: plan.version, ...confirmation });

    async function activePlan(options) {
        const response = await activate(await savedPlan(options));
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response.body;
    }

    const planStatus = async (id) => (await PreparationPlanModel.findById(id).lean()).status;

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
        requests.length = 0;
        answerWith();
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

    describe('missing work', () => {
        test('lists the unfinished pizzas that no Active plan allocates, in acceptance order', async () => {
            const before = await as(manager, 'get', '/preparation-plans/missing-work');

            assert.equal(before.status, 200);
            assert.deepEqual(before.body.map((item) => item.workItemId), PIZZAS);
            assert.ok(before.body.every((item) => item.status === 'PENDING' && item.orderNumber && item.confirmedAt));

            await activePlan();

            assert.deepEqual((await as(manager, 'get', '/preparation-plans/missing-work')).body, []);
        });

        test('a new order after the activation is missing work; completed pizzas never are', async () => {
            await activePlan();
            await new MongoPizzaWorkItemRepository().insertMany([
                ...workItems({ orderNumber: 'ORD-000104', confirmedAt: new Date(), statuses: ['PENDING', 'COMPLETED'], firstSequence: 7 })
            ]);

            const response = await as(manager, 'get', '/preparation-plans/missing-work');

            assert.deepEqual(response.body.map((item) => item.workItemId), ['ORD-000104-01']);
        });
    });

    describe('impact preview', () => {
        test('without an Active plan, every pizza is added and nothing is superseded', async () => {
            const plan = await savedPlan();

            const response = await as(manager, 'get', `/preparation-plans/${plan.id}/impact`);

            assert.equal(response.status, 200);
            assert.deepEqual(response.body.supersedes, []);
            assert.deepEqual(response.body.blockers, []);
            assert.deepEqual(response.body.changes.map((change) => change.change), PIZZAS.map(() => 'ADDED'));
        });

        test('a revision names the plan it would supersede and the old and new values', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id, { ovenFor: { 'ORD-000101-01': 'oven-2' } });

            const response = await as(manager, 'get', `/preparation-plans/${revision.id}/impact`);

            assert.equal(response.status, 200);
            assert.equal(response.body.revisionOf, current.id);
            assert.deepEqual(response.body.supersedes.map((plan) => plan.planId), [current.id]);
            assert.ok(response.body.supersedes[0].activatedBy);
            assert.deepEqual(response.body.blockers, []);

            const reassigned = response.body.changes.find((change) => change.workItemId === 'ORD-000101-01');
            assert.equal(reassigned.change, 'REASSIGNED');
            assert.equal(reassigned.old.planId, current.id);
            assert.equal(reassigned.new.planId, revision.id);
            assert.equal(reassigned.new.ovenResourceId, 'oven-2');
            assert.notEqual(reassigned.old.ovenResourceId, 'oven-2');
        });

        test('reports what would block the activation and changes nothing', async () => {
            const current = await activePlan();
            const partial = await savedPlan({ omit: ['ORD-000103-01'] });
            const before = await PreparationPlanModel.find().sort({ _id: 1 }).lean();

            const response = await as(manager, 'get', `/preparation-plans/${partial.id}/impact`);

            assert.equal(response.status, 200);
            assert.deepEqual(response.body.blockers.map((blocker) => blocker.code), ['ALLOCATION_WOULD_BE_LOST']);
            assert.deepEqual(response.body.blockers[0].workItemIds, ['ORD-000103-01']);
            assert.deepEqual(await PreparationPlanModel.find().sort({ _id: 1 }).lean(), before);
            assert.equal(await planStatus(current.id), 'ACTIVE');
        });
    });

    describe('revision', () => {
        test('uses the stored Active result as the baseline and records which plan it revises', async () => {
            const current = await activePlan();
            requests.length = 0;

            const response = await as(manager, 'post', `/preparation-plans/${current.id}/revisions`, { horizonSeconds: 1800, ...ALGORITHM });

            assert.equal(response.status, 200, JSON.stringify(response.body));
            assert.equal(response.body.status, 'PROPOSED');
            assert.equal(response.body.revisionOf, current.id);
            assert.equal(response.body.baselineSnapshotId, current.snapshotId);
            assert.deepEqual(requests[0].baseline, current.result, 'the baseline is the stored result, not a client copy');
            assert.equal((await as(manager, 'get', `/preparation-plans/${response.body.planId}`)).body.revisionOf, current.id);
        });

        test('only an Active plan is revised', async () => {
            const saved = await savedPlan();

            const response = await as(manager, 'post', `/preparation-plans/${saved.id}/revisions`, ALGORITHM);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_NOT_ACTIVE');
            assert.equal((await as(manager, 'post', '/preparation-plans/PLN-00000000-0000-4000-8000-000000000000/revisions', ALGORITHM)).status, 404);
        });

        test('a client cannot send its own baseline or claim a revision', async () => {
            const current = await activePlan();

            const withBaseline = await as(manager, 'post', `/preparation-plans/${current.id}/revisions`, { ...ALGORITHM, baseline: current.result });
            const claimed = await as(manager, 'post', '/planning/schedules', { ...ALGORITHM, revisionOf: current.id });

            assert.equal(withBaseline.status, 400);
            assert.equal(claimed.status, 400);
        });
    });

    describe('confirmation', () => {
        test('superseding without confirming the previewed plans is refused and changes nothing', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id, { ovenFor: { 'ORD-000101-01': 'oven-2' } });

            const unconfirmed = await activate(revision, { reason: REASON });
            const other = await activate(revision, { supersedes: [revision.id], reason: REASON });

            assert.equal(unconfirmed.status, 409);
            assert.equal(unconfirmed.body.code, 'SUPERSESSION_NOT_CONFIRMED');
            assert.equal(other.status, 409);
            assert.equal(other.body.code, 'SUPERSESSION_NOT_CONFIRMED');
            assert.equal(await planStatus(current.id), 'ACTIVE');
            assert.equal(await planStatus(revision.id), 'SAVED');
        });

        test('superseding without a reason is refused and changes nothing', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id);

            const response = await activate(revision, { supersedes: [current.id] });

            assert.equal(response.status, 400);
            assert.equal(await planStatus(current.id), 'ACTIVE');
            assert.ok((await PlanAllocationModel.find().lean()).every((allocation) => allocation.planId === current.id));
        });

        test('a confirmed amendment records author, reason, time and old/new values', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id, { ovenFor: { 'ORD-000101-01': 'oven-2' } });

            const response = await activate(revision, { supersedes: [current.id], reason: REASON });

            assert.equal(response.status, 200, JSON.stringify(response.body));
            assert.equal(response.body.status, 'ACTIVE');
            assert.ok(response.body.activatedBy);
            assert.ok(response.body.activatedAt);
            assert.equal(response.body.amendment.reason, REASON);
            assert.deepEqual(response.body.amendment.supersedes, [current.id]);
            assert.deepEqual(response.body.amendment.changes.map((change) => [change.workItemId, change.change]), [['ORD-000101-01', 'REASSIGNED']]);
            assert.equal(response.body.amendment.changes[0].new.ovenResourceId, 'oven-2');

            assert.equal(await planStatus(current.id), 'SUPERSEDED');
            const allocation = await PlanAllocationModel.findOne({ workItemId: 'ORD-000101-01' }).lean();
            assert.equal(allocation.planId, revision.id);
            assert.equal(allocation.ovenResourceId, 'oven-2');
            assert.deepEqual((await as(manager, 'get', `/preparation-plans/${revision.id}`)).body.amendment, response.body.amendment);
        });

        test('a preview made before another activation is no longer valid', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id);
            const preview = (await as(manager, 'get', `/preparation-plans/${revision.id}/impact`)).body;

            const otherRevision = await savedRevision(current.id, { ovenFor: { 'ORD-000102-01': 'oven-2' } });
            assert.equal((await activate(otherRevision, { supersedes: [current.id], reason: 'Outro gestor' })).status, 200);

            const response = await activate(revision, { supersedes: preview.supersedes.map((plan) => plan.planId), reason: REASON });

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'SUPERSESSION_NOT_CONFIRMED');
            assert.equal(await planStatus(otherRevision.id), 'ACTIVE');
        });

        test('an amendment never restarts work that already started', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id);
            await PizzaWorkItemModel.updateOne({ _id: 'ORD-000101-01' }, { $set: { status: 'IN_PROGRESS', startedAt: new Date() } });

            const response = await activate(revision, { supersedes: [current.id], reason: REASON });

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'PLAN_STALE');
            assert.deepEqual(response.body.details, [{ workItemId: 'ORD-000101-01' }]);
            assert.equal(await planStatus(current.id), 'ACTIVE');
        });

        test('amending changes no pizza of the queue', async () => {
            const current = await activePlan();
            const revision = await savedRevision(current.id, { ovenFor: { 'ORD-000101-01': 'oven-2' } });
            const before = await PizzaWorkItemModel.find().sort({ _id: 1 }).lean();

            await activate(revision, { supersedes: [current.id], reason: REASON });

            assert.deepEqual(await PizzaWorkItemModel.find().sort({ _id: 1 }).lean(), before);
        });
    });

    describe('access', () => {
        test('only the Manager sees missing work, previews and revises', async () => {
            const current = await activePlan();

            assert.equal((await as(staff, 'get', '/preparation-plans/missing-work')).status, 403);
            assert.equal((await as(staff, 'get', `/preparation-plans/${current.id}/impact`)).status, 403);
            assert.equal((await as(staff, 'post', `/preparation-plans/${current.id}/revisions`, ALGORITHM)).status, 403);
            assert.equal((await request(app).get('/api/preparation-plans/missing-work')).status, 401);
        });
    });
});
