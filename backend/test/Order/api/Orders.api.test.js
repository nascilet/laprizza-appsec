'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../../helpers/fullApp');
const { COOKIE_NAME } = require('../../../src/presentation/security/SessionManager');
const OrderRateLimitMiddleware = require('../../../src/presentation/middleware/OrderRateLimitMiddleware');
const { trustProxySetting } = require('../../../src/main/app');
const bootstrapProductCategories = require('../../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const CustomerModel = require('../../../src/infrastructure/database/models/CustomerModel');
const OrderModel = require('../../../src/infrastructure/database/models/OrderModel');
const PizzaWorkItemModel = require('../../../src/infrastructure/database/models/PizzaWorkItemModel');
const DeliveryMarkerAssignmentModel = require('../../../src/infrastructure/database/models/DeliveryMarkerAssignmentModel');

const SERVICE_TOKEN = 'orders-api-test-service-token';
const NO_LIMIT = { submission: (req, res, next) => next(), quote: (req, res, next) => next() };

let keySequence = 0;
const nextKey = () => `api-key-${String(++keySequence).padStart(6, '0')}`;

describe('BCK12 - order and preparation queue API', () => {
    let context;
    let app;
    let margheritaId;
    let colaId;
    let customer;
    let otherCustomer;
    let manager;
    let staff;

    async function openSession(user) {
        const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
        const cookie = cookieFrom(login, COOKIE_NAME);
        const csrf = await request(app).get('/api/auth/csrf').set('Cookie', cookie);

        return { cookie, csrfToken: csrf.body.csrfToken };
    }

    async function createCustomer(customerNumber) {
        const user = await createLocalUser({ roles: ['Customer'] });
        await CustomerModel.create({ _id: customerNumber, userId: user._id, phoneNumber: '+351910000000' });

        return { user, session: await openSession(user) };
    }

    const order = (overrides = {}) => ({
        items: [{ kind: 'PREDEFINED', productId: margheritaId, pizzaSizeCode: 'MEDIUM', quantity: 2 }],
        fulfilment: { type: 'TABLE', markerCode: 'M07' },
        ...overrides
    });

    const submitAsGuest = (body, key = nextKey()) =>
        request(app).post('/api/orders').set('Idempotency-Key', key).send(body);

    const submitAs = (session, body, key = nextKey()) =>
        request(app)
            .post('/api/orders')
            .set('Cookie', session.cookie)
            .set('X-CSRF-Token', session.csrfToken)
            .set('Idempotency-Key', key)
            .send(body);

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
        colaId = (await ProductModel.findOne({ name: 'Cola 33cl' }).lean())._id;

        customer = await createCustomer('CUS-000901');
        otherCustomer = await createCustomer('CUS-000902');
        manager = await openSession(await createLocalUser({ roles: ['Manager'] }));
        staff = await openSession(await createLocalUser({ roles: ['Staff'] }));
    }, { timeout: 120000 });

    after(async () => {
        await context?.stop();
    });

    beforeEach(async () => {
        await Promise.all([
            OrderModel.deleteMany({}),
            PizzaWorkItemModel.deleteMany({}),
            DeliveryMarkerAssignmentModel.deleteMany({})
        ]);
    });

    describe('quote and submission (AC1-AC5)', () => {
        test('a guest quotes without creating anything', async () => {
            const response = await request(app).post('/api/orders/quote').send(order());

            assert.equal(response.status, 200);
            assert.equal(response.body.pizzaCount, 2);
            assert.equal(response.body.totalPrice, 25);
            assert.equal(await OrderModel.countDocuments(), 0);
            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments(), 0);
        });

        test('a guest submits, receives an access token once and reads the order with it', async () => {
            const key = nextKey();
            const created = await submitAsGuest(order(), key);

            assert.equal(created.status, 201);
            assert.equal(created.body.status, 'CONFIRMED');
            assert.equal(created.body.fulfilment.markerCode, 'M07');
            assert.equal(created.body.client.kind, 'GUEST');
            assert.equal(created.body.client.accessTokenHash, undefined);
            assert.deepEqual(created.body.pizzas.map(pizza => pizza.id),
                [`${created.body.orderNumber}-01`, `${created.body.orderNumber}-02`]);
            assert.ok(created.body.accessToken);

            const retry = await submitAsGuest(order(), key);
            assert.equal(retry.status, 200);
            assert.equal(retry.body.id, created.body.id);
            assert.equal(retry.body.confirmedAt, created.body.confirmedAt);
            assert.equal(retry.body.accessToken, undefined);

            const read = await request(app)
                .get(`/api/orders/${created.body.id}`)
                .set('X-Order-Access-Token', created.body.accessToken);
            assert.equal(read.status, 200);
            assert.equal(read.body.orderNumber, created.body.orderNumber);

            for (const token of [undefined, 'wrong-token']) {
                const denied = request(app).get(`/api/orders/${created.body.id}`);
                const response = token ? await denied.set('X-Order-Access-Token', token) : await denied;
                assert.equal(response.status, 404);
            }
        });

        test('a customer submits with the session and CSRF token; the order is bound to the account', async () => {
            const created = await submitAs(customer.session, order({ fulfilment: { type: 'NON_TABLE' } }));

            assert.equal(created.status, 201);
            assert.equal(created.body.client.customerNumber, 'CUS-000901');
            assert.equal(created.body.accessToken, undefined);

            const mine = await request(app).get('/api/customers/me/orders').set('Cookie', customer.session.cookie);
            assert.deepEqual(mine.body.map(item => item.id), [created.body.id]);

            const own = await request(app).get(`/api/orders/${created.body.id}`).set('Cookie', customer.session.cookie);
            assert.equal(own.status, 200);

            const other = await request(app).get(`/api/orders/${created.body.id}`).set('Cookie', otherCustomer.session.cookie);
            assert.equal(other.status, 404);
        });

        test('a signed-in submission without the CSRF token is rejected', async () => {
            const response = await request(app)
                .post('/api/orders')
                .set('Cookie', customer.session.cookie)
                .set('Idempotency-Key', nextKey())
                .send(order());

            assert.equal(response.status, 403);
        });

        test('staff and managers cannot submit orders in their own name', async () => {
            assert.equal((await submitAs(staff, order())).status, 403);
            assert.equal((await submitAs(manager, order())).status, 403);
            assert.equal(await OrderModel.countDocuments(), 0);
        });

        test('rejects malformed markers, missing keys and non-pizza items with clear errors', async () => {
            for (const markerCode of ['M00', 'm07', 'M7', 'M100', '', null]) {
                const response = await submitAsGuest(order({ fulfilment: { type: 'TABLE', markerCode } }));
                assert.equal(response.status, 400, markerCode);
                assert.equal(response.body.details[0].code, 'MARKER_INVALID', markerCode);
            }

            const markerWithoutTable = await submitAsGuest(order({ fulfilment: { type: 'NON_TABLE', markerCode: 'M07' } }));
            assert.equal(markerWithoutTable.status, 400);
            assert.equal(markerWithoutTable.body.details[0].code, 'MARKER_NOT_ALLOWED');

            for (const quantity of [0, 21, 1.5]) {
                const response = await submitAsGuest(order({
                    items: [{ kind: 'PREDEFINED', productId: margheritaId, pizzaSizeCode: 'MEDIUM', quantity }]
                }));
                assert.equal(response.status, 400, String(quantity));
                assert.equal(response.body.details[0].code, 'QUANTITY_INVALID', String(quantity));
            }

            const noKey = await request(app).post('/api/orders').send(order());
            assert.equal(noKey.status, 400);
            assert.equal(noKey.body.details[0].code, 'IDEMPOTENCY_KEY_INVALID');

            const cola = await submitAsGuest(order({
                items: [{ kind: 'PREDEFINED', productId: colaId, pizzaSizeCode: 'MEDIUM', quantity: 1 }]
            }));
            assert.equal(cola.status, 400);
            assert.equal(cola.body.details[0].code, 'ITEM_NOT_PIZZA');

            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments(), 0);
        });

        test('a marker in use returns 409 MARKER_IN_USE and a reused key 409 IDEMPOTENCY_KEY_REUSED', async () => {
            const key = nextKey();
            assert.equal((await submitAsGuest(order(), key)).status, 201);

            const inUse = await submitAsGuest(order());
            assert.equal(inUse.status, 409);
            assert.equal(inUse.body.code, 'MARKER_IN_USE');

            const reused = await submitAsGuest(order({ fulfilment: { type: 'NON_TABLE' } }), key);
            assert.equal(reused.status, 409);
            assert.equal(reused.body.code, 'IDEMPOTENCY_KEY_REUSED');
        });
    });

    describe('internal views and the preparation queue (AC6, AC7, AA08)', () => {
        test('managers and staff list orders and the queue; customers and guests cannot', async () => {
            const first = await submitAsGuest(order());
            const second = await submitAs(customer.session, order({ fulfilment: { type: 'NON_TABLE' } }));

            const orders = await request(app).get('/api/orders?status=CONFIRMED').set('Cookie', staff.cookie);
            assert.equal(orders.status, 200);
            assert.deepEqual(orders.body.map(item => item.id).sort(), [first.body.id, second.body.id].sort());

            const byMarker = await request(app).get('/api/orders?marker=M07').set('Cookie', manager.cookie);
            assert.deepEqual(byMarker.body.map(item => item.id), [first.body.id]);

            const feed = await request(app).get('/api/preparation-queue/items').set('Cookie', manager.cookie);
            assert.equal(feed.status, 200);
            assert.equal(feed.body.items.length, 4);
            const sequences = feed.body.items.map(item => item.acceptanceSequence);
            assert.deepEqual(sequences, [...sequences].sort((a, b) => a - b));
            assert.equal(feed.body.items[0].markerCode, 'M07');
            assert.equal(feed.body.items[0].serviceGroupId, first.body.orderNumber);

            const resumed = await request(app)
                .get(`/api/preparation-queue/items?afterSequence=${sequences[1]}`)
                .set('Cookie', staff.cookie);
            assert.deepEqual(resumed.body.items.map(item => item.acceptanceSequence), sequences.slice(2));

            const again = await request(app).get('/api/preparation-queue/items').set('Cookie', manager.cookie);
            assert.equal(again.body.items.length, 4);

            assert.equal((await request(app).get('/api/orders').set('Cookie', customer.session.cookie)).status, 403);
            assert.equal((await request(app).get('/api/preparation-queue/items').set('Cookie', customer.session.cookie)).status, 403);
            assert.equal((await request(app).get('/api/preparation-queue/items')).status, 401);
        });

        test('groups=open returns every pizza of the orders that are not ready yet', async () => {
            const complete = container => context.container.resolve(container);
            const open = await submitAsGuest(order());
            const done = await submitAs(customer.session, order({ fulfilment: { type: 'NON_TABLE' } }));

            const [firstOpen] = open.body.pizzas;
            await complete('startPizzaWorkItemService').execute({ workItemId: firstOpen.id });
            await complete('completePizzaWorkItemService').execute({ workItemId: firstOpen.id });
            for (const pizza of done.body.pizzas) {
                await complete('startPizzaWorkItemService').execute({ workItemId: pizza.id });
                await complete('completePizzaWorkItemService').execute({ workItemId: pizza.id });
            }

            const response = await request(app)
                .get('/api/planning/preparation-queue?groups=open')
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);

            assert.equal(response.status, 200);
            assert.deepEqual(
                response.body.items.map(item => [item.id, item.status]),
                [[`${open.body.orderNumber}-01`, 'COMPLETED'], [`${open.body.orderNumber}-02`, 'PENDING']]
            );

            const mixed = await request(app)
                .get('/api/preparation-queue/items?groups=open&status=PENDING')
                .set('Cookie', manager.cookie);
            assert.equal(mixed.status, 400);
        });

        test('the planning service reads the queue with its token and gets no client data', async () => {
            await submitAs(customer.session, order());

            assert.equal((await request(app).get('/api/planning/preparation-queue')).status, 401);

            const response = await request(app)
                .get('/api/planning/preparation-queue')
                .set('Authorization', `Bearer ${SERVICE_TOKEN}`);

            assert.equal(response.status, 200);
            assert.equal(response.body.items.length, 2);
            const text = JSON.stringify(response.body);
            assert.ok(!text.includes('CUS-000901'));
            assert.ok(!text.includes(customer.user._id));
        });

        test('a manager releases a blocked marker with a reason', async () => {
            await submitAsGuest(order());

            const noReason = await request(app)
                .post('/api/delivery-markers/M07/release')
                .set('Cookie', manager.cookie)
                .set('X-CSRF-Token', manager.csrfToken)
                .send({});
            assert.equal(noReason.status, 400);

            const byStaff = await request(app)
                .post('/api/delivery-markers/M07/release')
                .set('Cookie', staff.cookie)
                .set('X-CSRF-Token', staff.csrfToken)
                .send({ reason: 'Mesa livre' });
            assert.equal(byStaff.status, 403);

            const released = await request(app)
                .post('/api/delivery-markers/M07/release')
                .set('Cookie', manager.cookie)
                .set('X-CSRF-Token', manager.csrfToken)
                .send({ reason: 'Mesa livre' });
            assert.equal(released.status, 200);
            assert.equal(released.body.status, 'RELEASED');

            assert.equal((await submitAsGuest(order())).status, 201);
        });
    });

    describe('rate limits', () => {
        for (const bucket of ['submission', 'quote']) {
            test(`limits ${bucket} requests per client IP`, async () => {
                const limiter = new OrderRateLimitMiddleware();
                const req = { ip: '203.0.113.7' };
                const results = [];

                for (let i = 0; i <= OrderRateLimitMiddleware.LIMITS[bucket]; i += 1) {
                    limiter[bucket](req, {}, error => results.push(error ?? null));
                }

                assert.ok(results.slice(0, -1).every(result => result === null));
                assert.equal(results.at(-1).code, 'TOO_MANY_REQUESTS');
                assert.ok(results.at(-1).retryAfterSeconds > 0);

                const other = [];
                limiter[bucket]({ ip: '203.0.113.8' }, {}, error => other.push(error ?? null));
                assert.deepEqual(other, [null]);
            });
        }

        test('quotes and submissions have separate budgets', () => {
            const limiter = new OrderRateLimitMiddleware();
            const req = { ip: '203.0.113.9' };

            for (let i = 0; i < OrderRateLimitMiddleware.LIMITS.quote; i += 1) {
                limiter.quote(req, {}, () => {});
            }

            const results = [];
            limiter.submission(req, {}, error => results.push(error ?? null));
            assert.deepEqual(results, [null]);
        });

        test('uses the client address forwarded by the configured proxies', () => {
            assert.equal(trustProxySetting(''), false);
            assert.equal(trustProxySetting(undefined), false);
            assert.equal(trustProxySetting('1'), 1);
            assert.equal(trustProxySetting('loopback'), 'loopback');
        });
    });
});
