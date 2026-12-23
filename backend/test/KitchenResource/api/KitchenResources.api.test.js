'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../../helpers/fullApp');
const bootstrapPizzaComponentTypes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const KitchenConfigurationModel = require('../../../src/infrastructure/database/models/KitchenConfigurationModel');
const KitchenConfigurationRevisionModel = require('../../../src/infrastructure/database/models/KitchenConfigurationRevisionModel');
const ResourceAvailabilityChangeModel = require('../../../src/infrastructure/database/models/ResourceAvailabilityChangeModel');
const PreparationTimingRulesModel = require('../../../src/infrastructure/database/models/PreparationTimingRulesModel');
const PizzaComponentTypeModel = require('../../../src/infrastructure/database/models/PizzaComponentTypeModel');
const BootstrapStateModel = require('../../../src/infrastructure/database/models/BootstrapStateModel');
const CounterModel = require('../../../src/infrastructure/database/models/CounterModel');
const PreparationTimingRules = require('../../../src/domain/preparationTiming/PreparationTimingRules');
const { ROLES } = require('../../../src/domain/user/Role');

const SEED = require('../../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-b.json');

const SERVICE_TOKEN = 'kitchen-resources-test-token';

describe('BCK13 - kitchen resources, availability and timing rules API', () => {
    let context;
    let app;
    let manager;
    let staff;
    let customer;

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

    async function activeKitchen(content = structuredClone(SEED)) {
        const imported = await as(manager, 'post', '/kitchen-configurations/import', { content });
        assert.equal(imported.status, 201, JSON.stringify(imported.body));
        const activated = await as(manager, 'patch', `/kitchen-configurations/${imported.body.code}/activate`);
        assert.equal(activated.status, 200, JSON.stringify(activated.body));

        return activated.body;
    }

    const draftRules = changes => as(manager, 'post', '/preparation-timing-rules', {
        ...structuredClone(PreparationTimingRules.SPECIFICATION_DEFAULTS),
        ...changes
    });

    before(async () => {
        context = await startFullApp({ env: { BACKEND_SERVICE_TOKEN: SERVICE_TOKEN } });
        app = context.app;
        await bootstrapPizzaComponentTypes();

        manager = await openSession([ROLES.MANAGER]);
        staff = await openSession([ROLES.STAFF]);
        customer = await openSession([ROLES.CUSTOMER]);
    }, { timeout: 120000 });

    after(() => context?.stop());

    beforeEach(async () => {
        await Promise.all([
            KitchenConfigurationModel.deleteMany({}),
            KitchenConfigurationRevisionModel.deleteMany({}),
            ResourceAvailabilityChangeModel.deleteMany({}),
            PreparationTimingRulesModel.deleteMany({}),
            BootstrapStateModel.deleteMany({}),
            CounterModel.deleteMany({ _id: 'sequence:preparationTimingRules' })
        ]);
        await bootstrapPreparationTimingRules();
    });

    describe('resources of the active kitchen (AC1-AC3)', () => {
        test('staff read the resources of the active revision; customers cannot', async () => {
            const kitchen = await activeKitchen();

            const response = await as(staff, 'get', '/kitchen-resources');
            assert.equal(response.status, 200, JSON.stringify(response.body));
            assert.deepEqual(response.body.kitchenConfiguration, { code: kitchen.code, name: kitchen.name, revision: 1 });
            assert.deepEqual(response.body.resources.map(resource => resource.id), ['employee-1', 'employee-2', 'oven-1', 'oven-2']);
            assert.deepEqual(response.body.resources.find(resource => resource.id === 'oven-1').sceneBinding,
                { placement: 'pizzaOven', index: 0 });

            assert.equal((await as(customer, 'get', '/kitchen-resources')).status, 403);
            assert.equal((await request(app).get('/api/kitchen-resources')).status, 401);
        });

        test('every change of the configuration is a new revision; earlier revisions stay readable', async () => {
            const kitchen = await activeKitchen();
            const content = structuredClone(kitchen.content);
            content.operationalResources.push({ id: 'oven-3', type: 'OVEN', capacity: 4 });

            const updated = await as(manager, 'put', `/kitchen-configurations/${kitchen.code}`, { name: kitchen.name, content })
                .set('If-Match', '1');
            assert.equal(updated.status, 200, JSON.stringify(updated.body));
            assert.equal(updated.body.revision, 2);

            const stale = await as(manager, 'put', `/kitchen-configurations/${kitchen.code}`, { name: kitchen.name, content })
                .set('If-Match', '1');
            assert.equal(stale.status, 409);
            assert.equal(stale.body.code, 'STALE_VERSION');

            const first = await as(staff, 'get', `/kitchen-configurations/${kitchen.code}/revisions/1`);
            assert.equal(first.status, 200);
            assert.equal(first.body.content.operationalResources.length, 4);
            assert.equal((await as(staff, 'get', `/kitchen-configurations/${kitchen.code}/revisions/2`)).body.content.operationalResources.length, 5);
            assert.equal((await as(staff, 'get', `/kitchen-configurations/${kitchen.code}/revisions/9`)).status, 404);
        });

        test('revisions remain readable after their configuration is deleted', async () => {
            const first = await activeKitchen();
            await activeKitchen({ ...structuredClone(SEED), name: 'Replacement kitchen' });

            assert.equal((await as(manager, 'delete', `/kitchen-configurations/${first.code}`)).status, 200);
            const revision = await as(staff, 'get', `/kitchen-configurations/${first.code}/revisions/1`);
            assert.equal(revision.status, 200);
            assert.equal(revision.body.name, first.name);
        });

        test('invalid resources are rejected', async () => {
            const content = structuredClone(SEED);
            content.operationalResources[2].sceneBinding = { placement: 'pizzaOven', index: 3 };

            const response = await as(manager, 'post', '/kitchen-configurations/import', { content });
            assert.equal(response.status, 400);
            assert.equal(response.body.details[0].code, 'KITCHEN_RESOURCE_INVALID');
        });
    });

    describe('availability changes (AC4)', () => {
        test('a manager blocks a resource with a reason and revokes it; staff only read', async () => {
            await activeKitchen();
            const block = { from: '2030-01-01T12:00:00Z', to: '2030-01-01T12:30:00Z', unavailableSlots: 2, reason: 'Limpeza' };

            const created = await as(manager, 'post', '/kitchen-resources/oven-1/availability-changes', block);
            assert.equal(created.status, 201, JSON.stringify(created.body));
            assert.equal(created.body.unavailableSlots, 2);

            assert.equal((await as(staff, 'post', '/kitchen-resources/oven-1/availability-changes', block)).status, 403);

            const listed = await as(staff, 'get', '/kitchen-resources');
            assert.deepEqual(listed.body.availability.map(change => change.id), [created.body.id]);

            const revoked = await as(manager, 'post', `/kitchen-resources/availability-changes/${created.body.id}/revoke`,
                { reason: 'Registado por engano' });
            assert.equal(revoked.status, 200);
            assert.ok(revoked.body.revokedAt);
            assert.deepEqual((await as(staff, 'get', '/kitchen-resources')).body.availability, []);
            assert.equal((await as(staff, 'get', '/kitchen-resources?includeRevoked=true')).body.availability.length, 1);
        });

        test('rejects missing reasons, impossible intervals and unknown resources', async () => {
            await activeKitchen();
            const block = { from: '2030-01-01T12:00:00Z', to: '2030-01-01T12:30:00Z', reason: 'Avaria' };

            const noReason = await as(manager, 'post', '/kitchen-resources/oven-1/availability-changes', { ...block, reason: '' });
            assert.equal(noReason.status, 400);

            const backwards = await as(manager, 'post', '/kitchen-resources/oven-1/availability-changes',
                { ...block, to: '2030-01-01T11:00:00Z' });
            assert.equal(backwards.body.details[0].code, 'AVAILABILITY_INTERVAL_INVALID');

            const unknown = await as(manager, 'post', '/kitchen-resources/oven-9/availability-changes', block);
            assert.equal(unknown.status, 400);
            assert.equal(unknown.body.details[0].code, 'KITCHEN_RESOURCE_MISSING');

            const tooManySlots = await as(manager, 'post', '/kitchen-resources/oven-2/availability-changes',
                { ...block, unavailableSlots: 3 });
            assert.equal(tooManySlots.status, 400);
        });
    });

    describe('timing rules (AC3, AC4)', () => {
        test('the specification rules are active from the start', async () => {
            const response = await as(staff, 'get', '/preparation-timing-rules/active');

            assert.equal(response.status, 200);
            assert.equal(response.body.version, 'TR-001');
            assert.equal(response.body.cooking.firstDoughUnitSeconds, 60);
            assert.equal(response.body.componentTypeRoles.BASE_DOUGH, 'DOUGH');
        });

        test('a new version is a draft until activated; the previous one is retired and kept', async () => {
            await activeKitchen();
            const draft = await draftRules({ cooking: { firstDoughUnitSeconds: 70, perAdditionalDoughUnitSeconds: 10, perToppingEntrySeconds: 5 } });
            assert.equal(draft.status, 201, JSON.stringify(draft.body));
            assert.equal(draft.body.version, 'TR-002');
            assert.equal(draft.body.status, 'DRAFT');

            const activated = await as(manager, 'post', '/preparation-timing-rules/TR-002/activate');
            assert.equal(activated.status, 200, JSON.stringify(activated.body));

            const all = await as(staff, 'get', '/preparation-timing-rules');
            assert.deepEqual(all.body.map(rules => [rules.version, rules.status]), [['TR-002', 'ACTIVE'], ['TR-001', 'RETIRED']]);
            assert.equal((await as(manager, 'post', '/preparation-timing-rules/TR-001/activate')).status, 409);
            assert.equal((await as(staff, 'post', '/preparation-timing-rules', {})).status, 403);
        });

        test('activation requires a role for every component type and the resources of every activity', async () => {
            const withoutOvens = structuredClone(SEED);
            withoutOvens.operationalResources = withoutOvens.operationalResources.filter(resource => resource.type !== 'OVEN');
            await activeKitchen(withoutOvens);

            const draft = await draftRules({});
            const noOven = await as(manager, 'post', `/preparation-timing-rules/${draft.body.version}/activate`);
            assert.equal(noOven.status, 409);
            assert.equal(noOven.body.code, 'KITCHEN_RESOURCE_MISSING');

            await PizzaComponentTypeModel.create({ _id: 'GARNISH', name: 'Garnish', assemblyOrder: 9, minComponents: 0, maxComponents: null });
            try {
                const noRole = await as(manager, 'post', `/preparation-timing-rules/${draft.body.version}/activate`);
                assert.equal(noRole.status, 409);
                assert.equal(noRole.body.code, 'COMPONENT_TYPE_ROLE_MISSING');
            } finally {
                await PizzaComponentTypeModel.deleteOne({ _id: 'GARNISH' });
            }

            const unknownType = await draftRules({ componentTypeRoles: { ...PreparationTimingRules.SPECIFICATION_DEFAULTS.componentTypeRoles, UNKNOWN: 'TOPPING' } });
            assert.equal(unknownType.status, 400);
            assert.equal(unknownType.body.details[0].code, 'COMPONENT_TYPE_UNKNOWN');
        });
    });

    describe('inputs for the planning service (AC3, AC4)', () => {
        test('the planning service reads the kitchen revision, resources, availability and active rules together', async () => {
            const kitchen = await activeKitchen();
            await as(manager, 'post', '/kitchen-resources/employee-2/availability-changes',
                { from: '2030-01-01T12:00:00Z', to: null, reason: 'Ausente' });

            assert.equal((await request(app).get('/api/planning/preparation-definitions')).status, 401);

            const response = await request(app)
                .get('/api/planning/preparation-definitions')
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);

            assert.equal(response.status, 200, JSON.stringify(response.body));
            assert.deepEqual(response.body.kitchenConfiguration, { code: kitchen.code, name: kitchen.name, revision: 1 });
            assert.equal(response.body.resources.length, 4);
            assert.deepEqual(response.body.availability.map(change => change.resourceId), ['employee-2']);
            assert.equal(response.body.timingRules.version, 'TR-001');
        });

        test('a kitchen without ovens cannot be planned', async () => {
            const withoutOvens = structuredClone(SEED);
            withoutOvens.operationalResources = withoutOvens.operationalResources.filter(resource => resource.type !== 'OVEN');
            await activeKitchen(withoutOvens);

            const response = await request(app)
                .get('/api/planning/preparation-definitions')
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);

            assert.equal(response.status, 409);
            assert.equal(response.body.code, 'KITCHEN_RESOURCE_MISSING');
        });
    });
});
