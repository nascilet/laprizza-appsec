'use strict';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../helpers/fullApp');
const { COOKIE_NAME } = require('../../src/presentation/security/SessionManager');
const bootstrapProductCategories = require('../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapPreparationTimingRules = require('../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const ProductModel = require('../../src/infrastructure/database/models/ProductModel');
const CustomerModel = require('../../src/infrastructure/database/models/CustomerModel');
const SecurityEventModel = require('../../src/infrastructure/database/models/SecurityEventModel');
const { ROLES } = require('../../src/domain/user/Role');
const { PERMISSIONS, MATRIX } = require('../../src/domain/user/Permission');

const SERVICE_TOKEN = 'aa08-service-token';
const NO_LIMIT = { submission: (req, res, next) => next(), quote: (req, res, next) => next() };

let keySequence = 0;
const nextKey = () => `aa08-key-${String(++keySequence).padStart(6, '0')}`;

// AA08: the operational permission matrix is enforced on every API, also for
// direct calls, guessed identifiers, removed roles and inactive accounts.
describe('AA08 - operational permission matrix in the API', () => {
    let context;
    let app;
    let margheritaId;
    const sessions = {};
    const users = {};

    async function openSession(user) {
        const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
        assert.equal(login.status, 200, JSON.stringify(login.body));
        const cookie = cookieFrom(login, COOKIE_NAME);
        const csrf = await request(app).get('/api/auth/csrf').set('Cookie', cookie);

        return { cookie, csrf: csrf.body.csrfToken };
    }

    async function customerAccount(customerNumber, roles = [ROLES.CUSTOMER]) {
        const user = await createLocalUser({ roles });
        await CustomerModel.create({ _id: customerNumber, userId: user._id, phoneNumber: '+351910000000' });

        return user;
    }

    const call = (session, method, path, body) => {
        let pending = request(app)[method](path);

        if (session) {
            pending = pending.set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf);
        }

        return body === undefined ? pending : pending.send(body);
    };

    const order = () => ({
        items: [{ kind: 'PREDEFINED', productId: margheritaId, pizzaSizeCode: 'MEDIUM', quantity: 1 }],
        fulfilment: { type: 'NON_TABLE' }
    });

    const submit = (session, body = order()) => call(session, 'post', '/api/orders', body).set('Idempotency-Key', nextKey());

    before(async () => {
        context = await startFullApp({
            env: { BACKEND_SERVICE_TOKEN: SERVICE_TOKEN },
            overrides: { orderRateLimitMiddleware: NO_LIMIT }
        });
        app = context.app;

        await bootstrapProductCategories();
        await bootstrapAllergens();
        await bootstrapPizzaSizes();
        await bootstrapPizzaComponentTypes();
        await bootstrapProducts();
        await bootstrapPreparationTimingRules();
        margheritaId = (await ProductModel.findOne({ name: 'Margherita' }).lean())._id;

        users.Administrator = await createLocalUser({ roles: [ROLES.ADMINISTRATOR] });
        users.Manager = await createLocalUser({ roles: [ROLES.MANAGER] });
        users.Staff = await createLocalUser({ roles: [ROLES.STAFF] });
        users.Customer = await customerAccount('CUS-000801');

        for (const role of Object.keys(users)) {
            sessions[role] = await openSession(users[role]);
        }
        sessions.Guest = null;
    }, { timeout: 120000 });

    after(() => context?.stop());

    // Operational endpoints and the permission each one requires. The allowed
    // holders come from the matrix, so the API and the matrix cannot drift.
    const ENDPOINTS = [
        ['get', '/api/orders', PERMISSIONS.VIEW_ORDERS_AND_QUEUE],
        ['get', '/api/preparation-queue/items', PERMISSIONS.VIEW_ORDERS_AND_QUEUE],
        // Guests read their own order with its token (GET /api/orders/:id),
        // never through the account listing.
        ['get', '/api/customers/me/orders', PERMISSIONS.VIEW_OWN_ORDER, undefined, { accountsOnly: true }],
        ['post', '/api/delivery-markers/M07/release', PERMISSIONS.RELEASE_DELIVERY_MARKER, { reason: 'Mesa libertada' }],
        ['get', '/api/kitchen-resources', PERMISSIONS.VIEW_KITCHEN_RESOURCES],
        ['post', '/api/kitchen-resources/oven-1/availability-changes', PERMISSIONS.MANAGE_KITCHEN_RESOURCES, {}],
        ['get', '/api/preparation-timing-rules', PERMISSIONS.VIEW_KITCHEN_RESOURCES],
        ['post', '/api/preparation-timing-rules', PERMISSIONS.MANAGE_KITCHEN_RESOURCES, {}],
        ['get', '/api/kitchen-configurations/active', PERMISSIONS.VIEW_KITCHEN_VIEWER],
        ['get', '/api/kitchen-configurations', PERMISSIONS.MANAGE_KITCHEN_RESOURCES],
        ['post', '/api/planning/schedules', PERMISSIONS.MANAGE_PREPARATION_PLANS, {}],
        ['get', '/api/products', PERMISSIONS.MANAGE_CATALOGUE],
        ['get', '/api/users', PERMISSIONS.MANAGE_ACCOUNTS]
    ];

    for (const [method, path, permission, body, { accountsOnly = false } = {}] of ENDPOINTS) {
        for (const role of ['Administrator', 'Manager', 'Staff', 'Customer', 'Guest']) {
            const allowed = MATRIX[permission].includes(role) && !(accountsOnly && role === 'Guest');

            test(`${role} ${allowed ? 'may' : 'may not'} ${method.toUpperCase()} ${path} (${permission})`, async () => {
                const response = await call(sessions[role], method, path, body);

                if (allowed) {
                    assert.ok(![401, 403].includes(response.status), `${response.status} ${JSON.stringify(response.body)}`);
                } else {
                    assert.equal(response.status, role === 'Guest' ? 401 : 403, JSON.stringify(response.body));
                }
            });
        }
    }

    describe('ordering is the client\'s own submission', () => {
        test('guests and customers submit; staff, managers and administrators cannot', async () => {
            assert.equal((await submit(null)).status, 201);
            assert.equal((await submit(sessions.Customer)).status, 201);

            for (const role of ['Manager', 'Staff', 'Administrator']) {
                assert.equal((await submit(sessions[role])).status, 403, role);
            }
        });

        test('the public catalogue stays public', async () => {
            assert.equal((await request(app).get('/api/catalogue/products')).status, 200);
        });
    });

    describe('ownership and guessed identifiers', () => {
        test('an account order is read only by its owner and by Managers and Staff', async () => {
            const own = await submit(sessions.Customer);
            const id = own.body.order?.id ?? own.body.id;
            const other = await openSession(await customerAccount('CUS-000802'));

            assert.equal((await call(sessions.Customer, 'get', `/api/orders/${id}`)).status, 200);
            assert.equal((await call(sessions.Manager, 'get', `/api/orders/${id}`)).status, 200);
            assert.equal((await call(sessions.Staff, 'get', `/api/orders/${id}`)).status, 200);
            assert.equal((await call(other, 'get', `/api/orders/${id}`)).status, 404);
            assert.equal((await call(sessions.Administrator, 'get', `/api/orders/${id}`)).status, 404);
            assert.equal((await call(null, 'get', `/api/orders/${id}`)).status, 404);
        });

        test('a guest order needs its own token; order numbers and markers are not credentials', async () => {
            const first = await submit(null, { ...order(), fulfilment: { type: 'TABLE', markerCode: 'M41' } });
            const second = await submit(null);
            assert.equal(first.status, 201, JSON.stringify(first.body));
            const firstOrder = first.body.order ?? first.body;
            const secondOrder = second.body.order ?? second.body;
            const firstToken = first.body.accessToken;

            const read = (id, token) => request(app).get(`/api/orders/${id}`).set('X-Order-Access-Token', token);

            assert.equal((await read(firstOrder.id, firstToken)).status, 200);
            assert.equal((await read(secondOrder.id, firstToken)).status, 404);
            assert.equal((await read(firstOrder.id, 'M41')).status, 404);
            assert.equal((await read(firstOrder.id, firstOrder.orderNumber)).status, 404);
            assert.equal((await read('00000000-0000-4000-8000-000000000000', firstToken)).status, 404);
        });
    });

    describe('role changes and inactive accounts take effect immediately', () => {
        test('removing the Manager role denies the next request of the same session', async () => {
            const user = await createLocalUser({ roles: [ROLES.MANAGER, ROLES.STAFF] });
            const session = await openSession(user);

            assert.equal((await call(session, 'post', '/api/planning/schedules', {})).status !== 403, true);

            const changed = await call(sessions.Administrator, 'patch', `/api/users/${user._id}/roles`, { roles: [ROLES.STAFF] });
            assert.equal(changed.status, 200, JSON.stringify(changed.body));

            assert.equal((await call(session, 'post', '/api/planning/schedules', {})).status, 403);
            assert.equal((await call(session, 'get', '/api/preparation-queue/items')).status, 200);
        });

        test('a customer without the Customer role no longer reads their orders', async () => {
            const user = await customerAccount('CUS-000803', [ROLES.CUSTOMER, ROLES.STAFF]);
            const session = await openSession(user);
            const placed = await submit(session);
            assert.equal(placed.status, 201, JSON.stringify(placed.body));
            const id = placed.body.order?.id ?? placed.body.id;

            await call(sessions.Administrator, 'patch', `/api/users/${user._id}/roles`, { roles: [ROLES.MANAGER] });

            assert.equal((await call(session, 'get', '/api/customers/me/orders')).status, 403);
            assert.equal((await submit(session)).status, 403);
            // As a Manager the account still reads every order, as the matrix says.
            assert.equal((await call(session, 'get', `/api/orders/${id}`)).status, 200);
        });

        test('a deactivated account is rejected on its next request', async () => {
            const user = await createLocalUser({ roles: [ROLES.STAFF] });
            const session = await openSession(user);
            assert.equal((await call(session, 'get', '/api/preparation-queue/items')).status, 200);

            const changed = await call(sessions.Administrator, 'patch', `/api/users/${user._id}/status`, { active: false });
            assert.equal(changed.status, 200, JSON.stringify(changed.body));

            assert.equal((await call(session, 'get', '/api/preparation-queue/items')).status, 401);
        });
    });

    describe('service identities', () => {
        test('planning data is read only with the service token, never with a user session', async () => {
            const path = '/api/planning/schedule-inputs/PIS-00000000-0000-0000-0000-000000000000';

            assert.equal((await call(sessions.Manager, 'get', path)).status, 401);
            assert.equal((await request(app).get(path).set('Authorization', 'Bearer wrong')).status, 401);
            assert.equal((await request(app).get(path).set('Authorization', `Bearer ${SERVICE_TOKEN}`)).status, 404);
        });
    });

    describe('security events', () => {
        test('a denied request records the permission that was required', async () => {
            await SecurityEventModel.deleteMany({});

            await call(sessions.Staff, 'post', '/api/planning/schedules', {});

            let event = null;
            for (let attempt = 0; attempt < 20 && !event; attempt += 1) {
                event = await SecurityEventModel.findOne({ requiredPermission: PERMISSIONS.MANAGE_PREPARATION_PLANS }).lean();
                if (!event) {
                    await new Promise(resolve => setTimeout(resolve, 25));
                }
            }

            assert.ok(event, 'security event not recorded');
            assert.equal(event.status, 403);
            assert.equal(event.reason, 'role_not_allowed');
            assert.deepEqual(event.requiredRoles, [ROLES.MANAGER]);
            assert.equal(String(event.userId), String(users.Staff._id));
        });
    });
});
