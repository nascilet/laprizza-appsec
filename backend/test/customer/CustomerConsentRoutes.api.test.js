const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../src/domain/user/Role');
const CustomerController = require('../../src/presentation/controllers/CustomerController');
const createCustomerRoutes = require('../../src/presentation/routes/customer.routes');
const errorHandler = require('../../src/presentation/middleware/error.middleware');
const { createSecurity } = require('../helpers/security');
const { signSessionToken, sessionCookie, activeUserData } = require('../helpers/session');

describe('GDPR - Customer marketing consent and addresses API', () => {
    let mongoServer;
    let originalJwtSecret;
    let customerToken;
    let managerToken;
    let customerUserId;
    let services;
    let app;

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'customer-consent-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const customer = await UserModel.create(
            activeUserData({ email: 'customer-consent@example.com', roles: [ROLES.CUSTOMER] })
        );
        const manager = await UserModel.create(
            activeUserData({ email: 'manager-consent@example.com', roles: [ROLES.MANAGER] })
        );

        customerUserId = customer._id.toString();
        customerToken = signSessionToken({ sub: customerUserId });
        managerToken = signSessionToken({ sub: manager._id.toString() });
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

    beforeEach(() => {
        services = {
            registerCustomerAccountService: { execute: mock.fn() },
            updateCustomerService: { execute: mock.fn(async (customerNumber, body) => ({ customerNumber, ...body })) },
            updateMyCustomerProfileService: { execute: mock.fn(async (id, body) => ({ ...body })) },
            getCustomerByIdService: { execute: mock.fn() },
            getMyCustomerProfileService: { execute: mock.fn() },
            listCustomersService: { execute: mock.fn() },
            updateMyMarketingConsentService: {
                execute: mock.fn(async (userId, body) => ({
                    userId,
                    marketingConsent: { granted: body.granted, updatedAt: '2026-11-20T10:00:00.000Z' }
                }))
            }
        };

        app = express();
        app.use(express.json());
        app.use(
            '/api/customers',
            createCustomerRoutes(new CustomerController(services), createSecurity().routeGuards)
        );
        app.use(errorHandler);
    });

    test('a Customer grants their own marketing consent', async () => {
        const response = await request(app)
            .put('/api/customers/me/marketing-consent')
            .set('Cookie', sessionCookie(customerToken))
            .send({ granted: true });

        assert.equal(response.status, 200);
        assert.equal(response.body.marketingConsent.granted, true);

        const [userId, body] =
            services.updateMyMarketingConsentService.execute.mock.calls[0].arguments;

        assert.equal(userId, customerUserId);
        assert.deepEqual(body, { granted: true });
    });

    test('a Manager cannot change a Customer marketing consent', async () => {
        const response = await request(app)
            .put('/api/customers/me/marketing-consent')
            .set('Cookie', sessionCookie(managerToken))
            .send({ granted: true });

        assert.equal(response.status, 403);
        assert.equal(services.updateMyMarketingConsentService.execute.mock.callCount(), 0);
    });

    test('consent requires a boolean, not a string', async () => {
        const response = await request(app)
            .put('/api/customers/me/marketing-consent')
            .set('Cookie', sessionCookie(customerToken))
            .send({ granted: 'true' });

        assert.equal(response.status, 400);
        assert.equal(services.updateMyMarketingConsentService.execute.mock.callCount(), 0);
    });

    test('unauthenticated requests are rejected', async () => {
        const response = await request(app)
            .put('/api/customers/me/marketing-consent')
            .send({ granted: false });

        assert.equal(response.status, 401);
    });

    test('a Manager cannot set consent through the customer update endpoint', async () => {
        const response = await request(app)
            .patch('/api/customers/CUS-000001')
            .set('Cookie', sessionCookie(managerToken))
            .send({ marketingConsent: { granted: true } });

        assert.equal(response.status, 400);
        assert.equal(services.updateCustomerService.execute.mock.callCount(), 0);
    });

    test('a Customer updates their own addresses', async () => {
        const addresses = [{ street: 'Rua das Flores 12', city: 'Porto', postalCode: '4050-262' }];

        const response = await request(app)
            .patch('/api/customers/me')
            .set('Cookie', sessionCookie(customerToken))
            .send({ addresses });

        assert.equal(response.status, 200);
        assert.deepEqual(
            services.updateMyCustomerProfileService.execute.mock.calls[0].arguments[1],
            { addresses }
        );
    });

    test('a Manager lists every customer when no filter is given', async () => {
        services.listCustomersService.execute.mock.mockImplementation(async () => [
            { customerNumber: 'CUS-000001' }
        ]);

        const response = await request(app)
            .get('/api/customers')
            .set('Cookie', sessionCookie(managerToken));

        assert.equal(response.status, 200);
        assert.equal(response.body.count, 1);
        assert.deepEqual(
            services.listCustomersService.execute.mock.calls[0].arguments[0],
            { name: undefined, email: undefined, phoneNumber: undefined }
        );
    });

    test('customer list filters are still validated', async () => {
        const response = await request(app)
            .get('/api/customers?email=not-an-email')
            .set('Cookie', sessionCookie(managerToken));

        assert.equal(response.status, 400);
        assert.equal(services.listCustomersService.execute.mock.callCount(), 0);
    });

    test('a Manager searches with the filters in the body, out of the URL', async () => {
        services.listCustomersService.execute.mock.mockImplementation(async () => [
            { customerNumber: 'CUS-000001' }
        ]);

        const response = await request(app)
            .post('/api/customers/search')
            .set('Cookie', sessionCookie(managerToken))
            .send({ email: 'ana@example.com' });

        assert.equal(response.status, 200);
        assert.equal(response.body.count, 1);
        assert.equal(
            services.listCustomersService.execute.mock.calls[0].arguments[0].email,
            'ana@example.com'
        );
    });

    test('the search body is validated and reserved to Managers', async () => {
        const invalid = await request(app)
            .post('/api/customers/search')
            .set('Cookie', sessionCookie(managerToken))
            .send({ email: 'not-an-email' });

        const forbidden = await request(app)
            .post('/api/customers/search')
            .set('Cookie', sessionCookie(customerToken))
            .send({});

        assert.equal(invalid.status, 400);
        assert.equal(forbidden.status, 403);
        assert.equal(services.listCustomersService.execute.mock.callCount(), 0);
    });

    test('a Customer gives the consent for their own dietary restrictions', async () => {
        const body = { dietaryRestrictions: ['Gluten'], dietaryConsent: true };

        const response = await request(app)
            .patch('/api/customers/me')
            .set('Cookie', sessionCookie(customerToken))
            .send(body);

        assert.equal(response.status, 200);
        assert.deepEqual(
            services.updateMyCustomerProfileService.execute.mock.calls[0].arguments[1],
            body
        );
    });

    test('a Manager cannot set the dietary consent of a Customer', async () => {
        const response = await request(app)
            .patch('/api/customers/CUS-000001')
            .set('Cookie', sessionCookie(managerToken))
            .send({ dietaryRestrictions: ['Gluten'], dietaryConsent: true });

        assert.equal(response.status, 400);
        assert.equal(services.updateCustomerService.execute.mock.callCount(), 0);
    });

    test('unknown customer list filters are rejected', async () => {
        const response = await request(app)
            .get('/api/customers?role=admin')
            .set('Cookie', sessionCookie(managerToken));

        assert.equal(response.status, 400);
    });

    test('addresses with missing fields are rejected with details', async () => {
        const response = await request(app)
            .patch('/api/customers/me')
            .set('Cookie', sessionCookie(customerToken))
            .send({ addresses: [{ street: 'Rua das Flores 12' }] });

        assert.equal(response.status, 400);
        assert.ok(response.body.details.length >= 2);
    });
});
