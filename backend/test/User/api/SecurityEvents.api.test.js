const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const SecurityEventModel = require(
    '../../../src/infrastructure/database/models/SecurityEventModel'
);
const { ROLES } = require('../../../src/domain/user/Role');

// The stored records are not exposed through the API, so their content
// is verified here instead of in the Postman collection.
describe('AA05 - Recording of refused attempts', () => {
    let mongoServer;
    let originalJwtSecret;
    let app;
    let customer;
    let customerSession;

    const sessionFor = user =>
        jwt.sign(
            { sub: user._id.toString(), roles: user.roles },
            process.env.JWT_SECRET,
            { expiresIn: '1h', jwtid: crypto.randomUUID(), algorithm: 'HS256' }
        );

    // Recorded asynchronously, so the test polls for it.
    const waitForEvent = async filter => {
        for (let attempt = 0; attempt < 50; attempt++) {
            const event = await SecurityEventModel.findOne(filter).lean();

            if (event) {
                return event;
            }

            await new Promise(resolve => setTimeout(resolve, 20));
        }

        assert.fail(`No security event matching ${JSON.stringify(filter)}`);
    };

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'aa05-api-test-secret';

        mongoServer = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
        await mongoose.connect(mongoServer.getUri());
        await SecurityEventModel.syncIndexes();

        customer = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test Customer',
            email: 'customer-aa05@example.com',
            passwordHash: 'test-hash',
            roles: [ROLES.CUSTOMER],
            active: true,
            activatedAt: new Date()
        });
        customerSession = sessionFor(customer);

        const { csrfMiddleware, routeGuards } = createSecurity();
        const authenticateToken = routeGuards.authenticate;
        const authorizeRole = routeGuards.authorize;

        app = express();
        app.use(express.json());
        app.use('/api', csrfMiddleware.protect);
        app.get(
            '/api/management',
            authenticateToken,
            authorizeRole(ROLES.MANAGER),
            (req, res) => res.status(200).json({ ok: true })
        );
        app.post(
            '/api/management',
            authenticateToken,
            authorizeRole(ROLES.MANAGER),
            (req, res) => res.status(201).json({ ok: true })
        );
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }

        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalJwtSecret;
        }
    });

    beforeEach(async () => {
        await SecurityEventModel.deleteMany({});
    });

    test('records a request without a session as authentication_required (401)', async () => {
        const response = await request(app).get('/api/management');

        assert.strictEqual(response.status, 401);

        const event = await waitForEvent({ type: 'authentication_required' });
        assert.strictEqual(event.status, 401);
        assert.strictEqual(event.method, 'GET');
        assert.strictEqual(event.path, '/api/management');
        assert.strictEqual(event.userId, null);
    });

    test('records a missing role as access_denied (403) with user and required roles', async () => {
        const response = await request(app)
            .get('/api/management')
            .set('Cookie', `laprizza_session=${customerSession}`)
            .set('User-Agent', 'aa05-test-agent');

        assert.strictEqual(response.status, 403);

        const event = await waitForEvent({ type: 'access_denied' });
        assert.strictEqual(event.status, 403);
        assert.strictEqual(event.reason, 'role_not_allowed');
        assert.strictEqual(event.userId, customer._id.toString());
        assert.deepStrictEqual(event.roles, [ROLES.CUSTOMER]);
        assert.deepStrictEqual(event.requiredRoles, [ROLES.MANAGER]);
        assert.strictEqual(event.userAgent, 'aa05-test-agent');
        assert.ok(event.ip);
        assert.ok(event.createdAt instanceof Date);
    });

    test('never stores the session token, cookies, query string or request body', async () => {
        const secretInQuery = 'query-secret-value';
        const secretInBody = 'Body-Password-123!';

        const response = await request(app)
            .get(`/api/management?token=${secretInQuery}`)
            .set('Cookie', `laprizza_session=${customerSession}`);

        assert.strictEqual(response.status, 403);

        await request(app)
            .post('/api/management')
            .set('Cookie', `laprizza_session=${customerSession}`)
            .send({ password: secretInBody });

        await waitForEvent({ type: 'csrf_rejected' });
        const stored = JSON.stringify(await SecurityEventModel.find().lean());

        assert.ok(!stored.includes(customerSession), 'session token stored');
        assert.ok(!stored.includes('laprizza_session'), 'cookie stored');
        assert.ok(!stored.includes(secretInQuery), 'query string stored');
        assert.ok(!stored.includes(secretInBody), 'request body stored');
    });

    test('records a state-changing request without a CSRF token as csrf_rejected (403)', async () => {
        const response = await request(app)
            .post('/api/management')
            .set('Cookie', `laprizza_session=${customerSession}`)
            .send({});

        assert.strictEqual(response.status, 403);

        const event = await waitForEvent({ type: 'csrf_rejected' });
        assert.strictEqual(event.status, 403);
        assert.strictEqual(event.reason, 'invalid_csrf_token');
        assert.strictEqual(event.userId, customer._id.toString());
    });

    test('allowed requests are not recorded', async () => {
        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test Manager',
            email: `manager-${crypto.randomUUID()}@example.com`,
            passwordHash: 'test-hash',
            roles: [ROLES.MANAGER],
            active: true,
            activatedAt: new Date()
        });

        const response = await request(app)
            .get('/api/management')
            .set('Cookie', `laprizza_session=${sessionFor(manager)}`);

        assert.strictEqual(response.status, 200);

        await new Promise(resolve => setTimeout(resolve, 100));
        assert.strictEqual(await SecurityEventModel.countDocuments(), 0);
    });

    test('expires records after 90 days', async () => {
        const indexes = await SecurityEventModel.collection.indexes();
        const ttl = indexes.find(index => index.key.createdAt === 1);

        assert.ok(ttl, 'TTL index on createdAt');
        assert.strictEqual(ttl.expireAfterSeconds, 90 * 24 * 60 * 60);
    });
});
