const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../../src/domain/user/Role');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ValidationError = require('../../../src/application/errors/ValidationError');
const PredefinedPizzaController = require(
    '../../../src/presentation/controllers/PredefinedPizzaController'
);
const createPredefinedPizzaRoutes = require(
    '../../../src/presentation/routes/predefinedPizza.routes'
);
const errorHandler = require('../../../src/presentation/middleware/error.middleware');
const { SIZES, makePredefinedPizza } = require('../fixtures');

describe('BCK10 - Predefined Pizza API', () => {
    const baseUrl = '/api/predefined-pizzas';
    const pizzaId = '3f1c2b7e-8a4d-4c5e-9f6a-1b2c3d4e5f60';
    const doughId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

    let mongoServer;
    let originalJwtSecret;
    let managerToken;
    let otherRoleToken;
    let services;
    let app;

    const tokenFor = userId =>
        jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, { expiresIn: '1h', jwtid: crypto.randomUUID() });

    const configuration = {
        predefinedPizzaId: pizzaId,
        name: 'Margherita',
        components: [{
            productId: doughId,
            name: 'Traditional Dough',
            active: true,
            pizzaComponentType: { code: 'BASE_DOUGH', name: 'Base Dough', assemblyOrder: 1 }
        }]
    };

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck10-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const otherRole = Object.values(ROLES).find(role => role !== ROLES.MANAGER);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test Manager',
            email: 'manager-bck10@example.com',
            passwordHash: 'test-hash',
            roles: [ROLES.MANAGER],
            active: true,
            activatedAt: new Date()
        });

        const other = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'other-bck10@example.com',
            passwordHash: 'test-hash',
            roles: [otherRole],
            active: true,
            activatedAt: new Date()
        });

        managerToken = tokenFor(manager._id);
        otherRoleToken = tokenFor(other._id);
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
            createPredefinedPizzaService: { execute: mock.fn() },
            getDefaultPizzaConfigurationService: {
                execute: mock.fn(async () => configuration)
            },
            updateDefaultPizzaConfigurationService: { execute: mock.fn(async () => {}) },
            getAvailablePizzaSizesService: { execute: mock.fn() }
        };

        app = express();
        app.use(express.json());
        app.use('/api', createPredefinedPizzaRoutes(new PredefinedPizzaController(services), createSecurity().routeGuards));
        app.use(errorHandler);
    });

    const validBody = {
        name: 'Margherita',
        description: 'Tomato, mozzarella and basil',
        categoryCode: 'category-1',
        components: [doughId]
    };

    test('POST creates a predefined pizza and returns 201', async () => {
        services.createPredefinedPizzaService.execute.mock.mockImplementation(
            async () => makePredefinedPizza([doughId], { id: pizzaId })
        );

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(validBody);

        assert.strictEqual(response.status, 201);
        assert.strictEqual(response.headers.location, `${baseUrl}/${pizzaId}`);
        assert.strictEqual(response.body.id, pizzaId);
        assert.strictEqual(response.body.isSellable, true);
        assert.strictEqual(response.body.sellingInformation, null);
        assert.deepStrictEqual(response.body.defaultPizzaConfiguration, {
            components: [doughId]
        });
    });

    test('POST rejects missing components with 400', async () => {
        const { components, ...body } = validBody;

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(body);

        assert.strictEqual(response.status, 400);
        assert.strictEqual(services.createPredefinedPizzaService.execute.mock.callCount(), 0);
    });

    test('POST rejects duplicated components with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ ...validBody, components: [doughId, doughId] });

        assert.strictEqual(response.status, 400);
        assert.strictEqual(services.createPredefinedPizzaService.execute.mock.callCount(), 0);
    });

    test('POST rejects a fixed selling price with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ ...validBody, sellingInformation: { price: 9 } });

        assert.strictEqual(response.status, 400);
    });

    test('POST returns 400 when a composition rule is violated', async () => {
        services.createPredefinedPizzaService.execute.mock.mockImplementation(async () => {
            throw new ValidationError(
                'Default pizza configuration requires at least 1 component(s) of type Base Dough.'
            );
        });

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(validBody);

        assert.strictEqual(response.status, 400);
        assert.deepStrictEqual(response.body, {
            message: 'Default pizza configuration requires at least 1 component(s) of type Base Dough.'
        });
    });

    test('GET returns the default configuration', async () => {
        const response = await request(app)
            .get(`${baseUrl}/${pizzaId}/default-configuration`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, configuration);
    });

    test('GET returns 404 for an unknown predefined pizza', async () => {
        services.getDefaultPizzaConfigurationService.execute.mock.mockImplementation(async () => {
            throw new NotFoundError('Predefined pizza not found.');
        });

        const response = await request(app)
            .get(`${baseUrl}/${pizzaId}/default-configuration`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 404);
        assert.deepStrictEqual(response.body, { message: 'Predefined pizza not found.' });
    });

    test('GET rejects an invalid identifier with 400', async () => {
        const response = await request(app)
            .get(`${baseUrl}/not-a-uuid/default-configuration`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 400);
        assert.strictEqual(
            services.getDefaultPizzaConfigurationService.execute.mock.callCount(),
            0
        );
    });

    test('PUT replaces the default configuration and returns it', async () => {
        const response = await request(app)
            .put(`${baseUrl}/${pizzaId}/default-configuration`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ components: [doughId] });

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, configuration);
        assert.deepStrictEqual(
            services.updateDefaultPizzaConfigurationService.execute.mock.calls[0].arguments,
            [pizzaId, { components: [doughId] }]
        );
    });

    test('PUT rejects unknown fields with 400', async () => {
        const response = await request(app)
            .put(`${baseUrl}/${pizzaId}/default-configuration`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ components: [doughId], pizzaSizeCode: SIZES.small.code });

        assert.strictEqual(response.status, 400);
        assert.strictEqual(
            services.updateDefaultPizzaConfigurationService.execute.mock.callCount(),
            0
        );
    });

    test('GET returns the available pizza sizes with prices and why the others are unavailable', async () => {
        const problem = { componentId: 'component-1', componentName: 'Mozzarella', reason: 'SIZE_NOT_CONFIGURED' };

        services.getAvailablePizzaSizesService.execute.mock.mockImplementation(async () => ({
            predefinedPizzaId: pizzaId,
            availablePizzaSizes: [SIZES.small],
            unavailablePizzaSizes: [{ pizzaSize: SIZES.large, problems: [problem] }],
            priceOf: () => 7.5
        }));

        const response = await request(app)
            .get(`${baseUrl}/${pizzaId}/available-sizes`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, {
            predefinedPizzaId: pizzaId,
            count: 1,
            availablePizzaSizes: [{ code: SIZES.small.code, name: 'Small', price: 7.5 }],
            unavailablePizzaSizes: [{ code: SIZES.large.code, name: SIZES.large.name, problems: [problem] }]
        });
    });

    test('returns 401 without authentication', async () => {
        for (const [method, url] of [
            ['post', baseUrl],
            ['get', `${baseUrl}/${pizzaId}/default-configuration`],
            ['put', `${baseUrl}/${pizzaId}/default-configuration`],
            ['get', `${baseUrl}/${pizzaId}/available-sizes`]
        ]) {
            const response = await request(app)[method](url).send(validBody);

            assert.strictEqual(response.status, 401, `${method.toUpperCase()} ${url}`);
        }
    });

    test('returns 403 for users without the Manager role', async () => {
        for (const [method, url] of [
            ['post', baseUrl],
            ['get', `${baseUrl}/${pizzaId}/default-configuration`],
            ['put', `${baseUrl}/${pizzaId}/default-configuration`],
            ['get', `${baseUrl}/${pizzaId}/available-sizes`]
        ]) {
            const response = await request(app)[method](url)
                .set('Cookie', `laprizza_session=${otherRoleToken}`)
                .send(validBody);

            assert.strictEqual(response.status, 403, `${method.toUpperCase()} ${url}`);
        }

        assert.strictEqual(services.createPredefinedPizzaService.execute.mock.callCount(), 0);
    });
});
