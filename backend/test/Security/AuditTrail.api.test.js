'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../helpers/fullApp');
const bootstrapPreparationTimingRules = require('../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const SecurityEventModel = require('../../src/infrastructure/database/models/SecurityEventModel');
const KitchenConfigurationModel = require('../../src/infrastructure/database/models/KitchenConfigurationModel');
const KitchenConfigurationRevisionModel = require('../../src/infrastructure/database/models/KitchenConfigurationRevisionModel');
const PizzaWorkItemModel = require('../../src/infrastructure/database/models/PizzaWorkItemModel');
const PlanningInputSnapshotModel = require('../../src/infrastructure/database/models/PlanningInputSnapshotModel');
const PreparationPlanModel = require('../../src/infrastructure/database/models/PreparationPlanModel');
const PlanAllocationModel = require('../../src/infrastructure/database/models/PlanAllocationModel');
const ResourceAvailabilityChangeModel = require('../../src/infrastructure/database/models/ResourceAvailabilityChangeModel');
const MongoPizzaWorkItemRepository = require('../../src/infrastructure/database/repositories/MongoPizzaWorkItemRepository');
const { currentCorrelationId } = require('../../src/application/correlation/requestContext');
const { ROLES } = require('../../src/domain/user/Role');
const { workItems } = require('../Planning/helpers/preparationQueue');

const SEED = require('../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json');
const { result: EXAMPLE_RESULT } = require('../../../docs/contracts/preparation-planning-v1.example.json');

const SERVICE_TOKEN = 'audit-trail-test-token';
const ALGORITHM = { algorithm: { id: 'EXHAUSTIVE' }, computationBudget: { maxMillis: 10000, maxItems: 8 } };
// Field names and values that must never reach a record.
const SECRETS = /"password"|passwordHash|laprizza_session|csrfToken|Bearer |@example\.com/i;

// AA09 (ADR-0037): logins, refusals, changes and AI service accesses are
// recorded with actor, target, outcome and correlation identifier, and only
// the Administrator reads them.
describe('AA09 - audit trail and cross-service correlation', () => {
    let context;
    let app;
    let sessions;
    let users;

    // Stands in for the Prolog service. Like the real one, it forwards the
    // X-Correlation-Id of the back end's call when it reads the snapshot.
    const fakePlanningService = {
        async schedule(scheduleRequest) {
            const correlationId = currentCorrelationId();
            const pending = request(app)
                .get(`/api/planning/schedule-inputs/${scheduleRequest.snapshotId}`)
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);
            const read = await (correlationId ? pending.set('X-Correlation-Id', correlationId) : pending);

            return {
                ...structuredClone(EXAMPLE_RESULT),
                snapshotId: scheduleRequest.snapshotId,
                planOrigin: read.body.planOrigin,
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

        return { user, session: { cookie, csrf } };
    }

    const as = (session, method, path, body, headers = {}) => {
        let pending = request(app)[method](`/api${path}`);
        if (session) pending = pending.set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf);
        for (const [name, value] of Object.entries(headers)) pending = pending.set(name, value);
        return body === undefined ? pending : pending.send(body);
    };

    // Records are written without delaying the response.
    async function eventually(query, count = 1) {
        for (let attempt = 0; attempt < 50; attempt += 1) {
            const found = await SecurityEventModel.find(query).sort({ createdAt: 1 }).lean();
            if (found.length >= count) return found;
            await new Promise((resolve) => setTimeout(resolve, 40));
        }
        assert.fail(`No security event matched ${JSON.stringify(query)}`);
    }

    const noSecrets = (events) => {
        for (const event of events) {
            assert.doesNotMatch(JSON.stringify(event), SECRETS, JSON.stringify(event));
        }
    };

    before(async () => {
        context = await startFullApp({
            env: { BACKEND_SERVICE_TOKEN: SERVICE_TOKEN },
            overrides: { planningService: fakePlanningService }
        });
        app = context.app;
        await bootstrapPreparationTimingRules();

        users = {};
        sessions = {};
        for (const [name, role] of [['manager', ROLES.MANAGER], ['staff', ROLES.STAFF], ['admin', ROLES.ADMINISTRATOR]]) {
            const opened = await openSession([role]);
            users[name] = opened.user;
            sessions[name] = opened.session;
        }
    }, { timeout: 120000 });

    after(() => context?.stop());

    beforeEach(async () => {
        await Promise.all([
            SecurityEventModel.deleteMany({}),
            KitchenConfigurationModel.deleteMany({}),
            KitchenConfigurationRevisionModel.deleteMany({}),
            PizzaWorkItemModel.deleteMany({}),
            PlanningInputSnapshotModel.deleteMany({}),
            PreparationPlanModel.deleteMany({}),
            PlanAllocationModel.deleteMany({}),
            ResourceAvailabilityChangeModel.deleteMany({})
        ]);
    });

    async function activeKitchen() {
        const imported = await as(sessions.manager, 'post', '/kitchen-configurations/import', { content: structuredClone(SEED) });
        assert.equal(imported.status, 201, JSON.stringify(imported.body));
        assert.equal((await as(sessions.manager, 'patch', `/kitchen-configurations/${imported.body.code}/activate`)).status, 200);
    }

    // The pizzas of the shared contract example, which the stand-in planner answers with.
    async function examplePizzas() {
        const confirmedAt = new Date(Date.now() - 120000);
        await new MongoPizzaWorkItemRepository().insertMany([
            ...workItems({ orderNumber: 'ORD-000101', confirmedAt, statuses: ['PENDING', 'PENDING', 'PENDING'] }),
            ...workItems({ orderNumber: 'ORD-000102', confirmedAt, statuses: ['PENDING', 'PENDING'], firstSequence: 4 }),
            ...workItems({ orderNumber: 'ORD-000103', confirmedAt, statuses: ['PENDING'], firstSequence: 6 })
        ]);
    }

    describe('correlation identifier', () => {
        test('every API response carries one; a valid one from the caller is kept, an invalid one replaced', async () => {
            const created = await request(app).get('/api/health');
            const kept = await request(app).get('/api/health').set('X-Correlation-Id', 'spa-0001-abcd');
            const replaced = await request(app).get('/api/health').set('X-Correlation-Id', 'bad id with spaces');

            assert.equal(created.status, 200);
            assert.match(created.headers['x-correlation-id'], /^[0-9a-f-]{36}$/);
            assert.equal(kept.headers['x-correlation-id'], 'spa-0001-abcd');
            assert.match(replaced.headers['x-correlation-id'], /^[0-9a-f-]{36}$/);
        });
    });

    describe('authentication', () => {
        test('a successful login is recorded with the user, never the email or the password', async () => {
            const user = await createLocalUser({ roles: [ROLES.STAFF] });
            const login = await request(app).post('/api/auth/login')
                .set('X-Correlation-Id', 'login-ok-0001')
                .send({ email: user.email, password: PASSWORD });

            assert.equal(login.status, 200);
            const [event] = await eventually({ action: 'LOGIN_PASSWORD', correlationId: 'login-ok-0001' });

            assert.equal(event.type, 'authentication');
            assert.equal(event.outcome, 'SUCCESS');
            assert.equal(event.actorKind, 'USER');
            assert.equal(event.userId, String(user._id));
            assert.deepEqual(event.roles, [ROLES.STAFF]);
            assert.equal(event.timeZone, 'UTC');
            noSecrets([event]);
        });

        test('a failed login is recorded as anonymous with its reason code only', async () => {
            const user = await createLocalUser({ roles: [ROLES.STAFF] });
            const login = await request(app).post('/api/auth/login')
                .set('X-Correlation-Id', 'login-ko-0001')
                .send({ email: user.email, password: 'wrong-password-123' });

            assert.equal(login.status, 401);
            const [event] = await eventually({ action: 'LOGIN_PASSWORD', correlationId: 'login-ko-0001' });

            assert.equal(event.outcome, 'FAILURE');
            assert.equal(event.actorKind, 'ANONYMOUS');
            assert.equal(event.userId, null);
            assert.equal(event.code, 'INVALID_CREDENTIALS');
            noSecrets([event]);
        });

        test('the AI service with a wrong token is a failed service authentication', async () => {
            const response = await request(app).get('/api/planning/preparation-queue')
                .set('Authorization', 'Bearer wrong-token')
                .set('X-Correlation-Id', 'svc-ko-00001');

            assert.equal(response.status, 401);
            const [event] = await eventually({ action: 'SERVICE_AUTHENTICATION', correlationId: 'svc-ko-00001' });

            assert.equal(event.outcome, 'FAILURE');
            assert.equal(event.code, 'UNAUTHORIZED');
            noSecrets([event]);
        });
    });

    describe('denied access', () => {
        test('a refused request keeps the AA05 record and gains the correlation identifier', async () => {
            const response = await as(sessions.staff, 'post', '/planning/schedules', ALGORITHM, { 'X-Correlation-Id': 'denied-0001' });

            assert.equal(response.status, 403);
            const [event] = await eventually({ correlationId: 'denied-0001' });

            assert.equal(event.type, 'access_denied');
            assert.equal(event.outcome, 'DENIED');
            assert.equal(event.requiredPermission, 'MANAGE_PREPARATION_PLANS');
            assert.equal(await SecurityEventModel.countDocuments({ type: 'change' }), 0);
        });
    });

    describe('plan changes across services', () => {
        test('one correlation identifier links the Manager request, the AI read and the plan changes', async () => {
            await activeKitchen();
            await examplePizzas();

            const proposal = await as(sessions.manager, 'post', '/planning/schedules', ALGORITHM, { 'X-Correlation-Id': 'workflow-0001' });
            assert.equal(proposal.status, 200, JSON.stringify(proposal.body));
            assert.equal(proposal.headers['x-correlation-id'], 'workflow-0001');

            const linked = await eventually({ correlationId: 'workflow-0001' }, 2);
            const byAction = Object.fromEntries(linked.map((event) => [event.action, event]));

            assert.equal(byAction.PLANNING_INPUTS_READ.type, 'service_access');
            assert.equal(byAction.PLANNING_INPUTS_READ.actorKind, 'SERVICE');
            assert.equal(byAction.PLANNING_INPUTS_READ.outcome, 'SUCCESS');
            assert.equal(byAction.PLANNING_INPUTS_READ.targetId, proposal.body.snapshotId);
            assert.equal(byAction.PLAN_PROPOSED.type, 'change');
            assert.equal(byAction.PLAN_PROPOSED.outcome, 'SUCCESS');
            assert.equal(byAction.PLAN_PROPOSED.userId, String(users.manager._id));
            assert.equal(byAction.PLAN_PROPOSED.targetType, 'preparation_plan');
            assert.equal(byAction.PLAN_PROPOSED.targetId, proposal.body.planId);
            assert.equal(byAction.PLAN_PROPOSED.details.snapshotId, proposal.body.snapshotId);

            const planId = proposal.body.planId;
            const saved = await as(sessions.manager, 'post', `/preparation-plans/${planId}/save`, { version: proposal.body.version });
            assert.equal(saved.status, 200);
            const activated = await as(sessions.manager, 'post', `/preparation-plans/${planId}/activation`, { version: saved.body.version });
            assert.equal(activated.status, 200, JSON.stringify(activated.body));

            const [savedEvent] = await eventually({ action: 'PLAN_SAVED', targetId: planId });
            const [activatedEvent] = await eventually({ action: 'PLAN_ACTIVATED', targetId: planId });
            assert.equal(savedEvent.outcome, 'SUCCESS');
            assert.equal(activatedEvent.outcome, 'SUCCESS');
            assert.equal(activatedEvent.details.version, saved.body.version);
            noSecrets([...linked, savedEvent, activatedEvent]);
        });

        test('a refused change is recorded as a failure with its error code', async () => {
            await activeKitchen();
            await examplePizzas();
            const proposal = await as(sessions.manager, 'post', '/planning/schedules', ALGORITHM);

            const stale = await as(sessions.manager, 'post', `/preparation-plans/${proposal.body.planId}/save`, { version: proposal.body.version + 5 });

            assert.equal(stale.status, 409);
            const [event] = await eventually({ action: 'PLAN_SAVED', targetId: proposal.body.planId });
            assert.equal(event.outcome, 'FAILURE');
            assert.equal(event.code, stale.body.code);
            // The request as it arrived, although the error left the router.
            assert.equal(event.path, `/api/preparation-plans/${proposal.body.planId}/save`);
        });
    });

    describe('roles, accounts and resource availability', () => {
        test('role removal and account deactivation are recorded with the Administrator and the account', async () => {
            const target = await createLocalUser({ roles: [ROLES.MANAGER] });

            assert.equal((await as(sessions.admin, 'patch', `/users/${target._id}/roles`, { roles: [ROLES.STAFF] })).status, 200);
            assert.equal((await as(sessions.admin, 'patch', `/users/${target._id}/status`, { active: false })).status, 200);

            const [roles] = await eventually({ action: 'ROLES_CHANGED', targetId: String(target._id) });
            const [status] = await eventually({ action: 'ACCOUNT_STATUS_CHANGED', targetId: String(target._id) });

            assert.equal(roles.userId, String(users.admin._id));
            assert.deepEqual(roles.details.roles, [ROLES.STAFF]);
            assert.equal(status.details.active, false);
            assert.equal(status.targetType, 'user');
            noSecrets([roles, status]);
        });

        test('availability changes and revocations are recorded with the resource and the change', async () => {
            await activeKitchen();
            const block = { from: '2030-01-01T12:00:00Z', to: '2030-01-01T12:30:00Z', unavailableSlots: 2, reason: 'Limpeza' };

            const created = await as(sessions.manager, 'post', '/kitchen-resources/oven-1/availability-changes', block);
            assert.equal(created.status, 201, JSON.stringify(created.body));
            await as(sessions.manager, 'post', `/kitchen-resources/availability-changes/${created.body.id}/revoke`, { reason: 'Engano' });

            const [changed] = await eventually({ action: 'RESOURCE_AVAILABILITY_CHANGED' });
            const [revoked] = await eventually({ action: 'RESOURCE_AVAILABILITY_REVOKED' });

            assert.equal(changed.targetId, 'oven-1');
            assert.equal(changed.details.changeId, created.body.id);
            assert.equal(revoked.targetId, created.body.id);
            assert.equal(revoked.outcome, 'SUCCESS');
        });
    });

    describe('audit access', () => {
        test('the Administrator reads the trail by correlation identifier, newest first', async () => {
            await request(app).post('/api/auth/login').set('X-Correlation-Id', 'read-trail-01').send({ email: 'nobody@example.com', password: 'x-wrong-pass' });
            await eventually({ correlationId: 'read-trail-01' });

            const response = await as(sessions.admin, 'get', '/security-events?correlationId=read-trail-01');

            assert.equal(response.status, 200);
            assert.equal(response.body.length, 1);
            assert.equal(response.body[0].action, 'LOGIN_PASSWORD');
            assert.match(response.body[0].createdAt, /Z$/);
            assert.equal(response.body[0].timeZone, 'UTC');
            noSecrets(response.body);
        });

        test('Managers, Staff and guests cannot read it, and the refusal is itself recorded', async () => {
            assert.equal((await as(sessions.manager, 'get', '/security-events', undefined, { 'X-Correlation-Id': 'read-denied-1' })).status, 403);
            assert.equal((await as(sessions.staff, 'get', '/security-events')).status, 403);
            assert.equal((await request(app).get('/api/security-events')).status, 401);

            const [event] = await eventually({ correlationId: 'read-denied-1' });
            assert.equal(event.requiredPermission, 'VIEW_SECURITY_EVENTS');
        });

        test('invalid filters are refused', async () => {
            assert.equal((await as(sessions.admin, 'get', '/security-events?outcome=MAYBE')).status, 400);
            assert.equal((await as(sessions.admin, 'get', '/security-events?limit=10000')).status, 400);
        });
    });

    describe('retention', () => {
        test('records expire after 90 days', async () => {
            const indexes = await SecurityEventModel.collection.indexes();
            const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined);

            assert.deepEqual(ttl.key, { createdAt: 1 });
            assert.equal(ttl.expireAfterSeconds, 90 * 24 * 60 * 60);
        });
    });
});
