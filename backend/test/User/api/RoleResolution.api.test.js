const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const { createGoogleAuthController, pendingRegistrationCookie } = require('../../helpers/googleAuth');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const CustomerModel = require('../../../src/infrastructure/database/models/CustomerModel');
const ExternalIdentityModel = require(
    '../../../src/infrastructure/database/models/ExternalIdentityModel'
);
const { ROLES } = require('../../../src/domain/user/Role');
const createGoogleRoutes = require('../../../src/presentation/routes/google.routes');

// The Google registration flow cannot be reproduced in Postman because it
// depends on the sealed cookie created by the OpenID Connect callback.
describe('AA03 - Internal Role Resolution', () => {
    const frontendOrigin = 'http://localhost:4200';

    let mongoServer;
    let originalEnv;
    let app;

    const sessionFor = (userId, extraClaims = {}) =>
        jwt.sign(
            { sub: userId.toString(), ...extraClaims },
            process.env.JWT_SECRET,
            { expiresIn: '1h', jwtid: crypto.randomUUID(), algorithm: 'HS256' }
        );

    const googleIdentity = overrides => ({
        issuer: 'https://accounts.google.com',
        subject: crypto.randomUUID(),
        email: `${crypto.randomUUID()}@example.com`,
        name: 'Google Customer',
        ...overrides
    });

    const createUser = overrides => UserModel.create({
            _id: require('node:crypto').randomUUID(),
        name: 'Test User',
        email: `${crypto.randomUUID()}@example.com`,
        passwordHash: 'test-hash',
        roles: [ROLES.CUSTOMER],
        active: true,
        activatedAt: new Date(),
        ...overrides
    });

    before(async () => {
        originalEnv = {
            JWT_SECRET: process.env.JWT_SECRET,
            FRONTEND_URL: process.env.FRONTEND_URL
        };
        process.env.JWT_SECRET = 'aa03-api-test-secret';
        process.env.FRONTEND_URL = frontendOrigin;

        mongoServer = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
        await mongoose.connect(mongoServer.getUri());

        app = express();
        app.use(express.json());
        app.use('/api', createGoogleRoutes(createGoogleAuthController()));
        app.get('/api/protected', createSecurity().routeGuards.authenticate, (req, res) =>
            res.status(200).json({ roles: req.auth.roles })
        );
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }

        for (const [key, value] of Object.entries(originalEnv)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    });

    beforeEach(async () => {
        await Promise.all([
            UserModel.deleteMany({}),
            CustomerModel.deleteMany({}),
            ExternalIdentityModel.deleteMany({})
        ]);
    });

    describe('Google registration', () => {
        test('creates an active account with only the Customer role, sends no invitation and signs the user in', async () => {
            const identity = googleIdentity();

            const response = await request(app)
                .post('/api/auth/google/registration')
                .set('Origin', frontendOrigin)
                .set('Cookie', pendingRegistrationCookie(identity))
                .send({ phoneNumber: '+351912345678' });

            assert.strictEqual(response.status, 201);
            assert.strictEqual(response.body.activationRequired, false);

            const setCookies = response.headers['set-cookie'] || [];
            const sessionCookie = setCookies.find(cookie => cookie.startsWith('laprizza_session='));
            assert.ok(sessionCookie, 'the new account must be signed in');

            const user = await UserModel.findOne({ email: identity.email }).lean();
            assert.deepStrictEqual(user.roles, [ROLES.CUSTOMER]);
            assert.strictEqual(user.active, true);

            const customer = await CustomerModel.findOne({ userId: String(user._id) }).lean();
            assert.ok(customer, 'the account must have a customer record');

            const protectedResponse = await request(app)
                .get('/api/protected')
                .set('Cookie', sessionCookie.split(';')[0]);

            assert.strictEqual(protectedResponse.status, 200);
            assert.deepStrictEqual(protectedResponse.body.roles, [ROLES.CUSTOMER]);
        });

        test('returns 409 for an existing email and leaves that account unchanged', async () => {
            const existing = await createUser({
                roles: [ROLES.MANAGER],
                active: false,
                activatedAt: null
            });

            const response = await request(app)
                .post('/api/auth/google/registration')
                .set('Origin', frontendOrigin)
                .set('Cookie', pendingRegistrationCookie(googleIdentity({ email: existing.email })))
                .send({ phoneNumber: '+351912345678' });

            assert.strictEqual(response.status, 409);

            const reloaded = await UserModel.findById(existing._id).lean();
            assert.deepStrictEqual(reloaded.roles, [ROLES.MANAGER]);
            assert.strictEqual(reloaded.active, false);
            assert.strictEqual(await UserModel.countDocuments(), 1);
        });
    });

    describe('Protected requests', () => {
        test('use the roles stored in the database, not the roles in the session token', async () => {
            const user = await createUser({ roles: [ROLES.CUSTOMER] });

            const response = await request(app)
                .get('/api/protected')
                .set('Cookie', `laprizza_session=${sessionFor(user._id, { roles: [ROLES.ADMINISTRATOR] })}`);

            assert.strictEqual(response.status, 200);
            assert.deepStrictEqual(response.body.roles, [ROLES.CUSTOMER]);
        });

        test('deny an active account without roles with 403', async () => {
            const user = await createUser({ roles: [] });

            const response = await request(app)
                .get('/api/protected')
                .set('Cookie', `laprizza_session=${sessionFor(user._id)}`);

            assert.strictEqual(response.status, 403);
            assert.match(response.body.message, /Acesso negado/);
        });

        test('deny an account that became inactive with 401', async () => {
            const user = await createUser({ active: false, activatedAt: null });

            const response = await request(app)
                .get('/api/protected')
                .set('Cookie', `laprizza_session=${sessionFor(user._id)}`);

            assert.strictEqual(response.status, 401);
        });
    });
});
