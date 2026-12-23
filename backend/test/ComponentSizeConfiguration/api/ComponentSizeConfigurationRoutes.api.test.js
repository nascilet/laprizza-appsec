const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { signSessionToken } = require('../../helpers/session');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../../src/domain/user/Role');
const ComponentSizeConfiguration = require(
    '../../../src/domain/product/ComponentSizeConfiguration'
);
const DomainValidationError = require(
    '../../../src/domain/errors/DomainValidationError'
);
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ComponentSizeConfigurationController = require(
    '../../../src/presentation/controllers/ComponentSizeConfigurationController'
);
const createComponentSizeConfigurationRoutes = require(
    '../../../src/presentation/routes/componentSizeConfiguration.routes'
);
const errorHandler = require('../../../src/presentation/middleware/error.middleware');

describe('BCK08 - Component Size Configuration API', () => {
    const productId = '3f2b8c1e-9a4d-4f6b-8c2a-1d5e7f9a0b3c';
    const sizeId = 'SMALL';
    const baseUrl = `/api/products/${productId}/size-configurations`;

    let mongoServer;
    let originalJwtSecret;
    let managerToken;
    let otherRoleToken;
    let services;
    let app;

    const tokenFor = userId =>
        signSessionToken({ sub: userId.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const configuration = (overrides = {}) =>
        new ComponentSizeConfiguration({
            pizzaSizeCode: sizeId,
            price: 1.2,
            ...overrides
        });

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck08-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const otherRole = Object.values(ROLES).find(role => role !== ROLES.MANAGER);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'manager-bck08@example.com',
            passwordHash: 'test-hash',
            roles: [ROLES.MANAGER],
            active: true,
            activatedAt: new Date()
        });

        const other = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'other-bck08@example.com',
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
            configureComponentSizeService: { execute: mock.fn() },
            listComponentSizeConfigurationsService: { execute: mock.fn() },
            getComponentSizeConfigurationService: { execute: mock.fn() },
            removeComponentSizeConfigurationService: { execute: mock.fn() }
        };

        app = express();
        app.use(express.json());
        app.use(
            '/api',
            createComponentSizeConfigurationRoutes(
                new ComponentSizeConfigurationController(services),
                createSecurity().routeGuards
            )
        );
        app.use(errorHandler);
    });

    test('PUT creates a configuration and returns 201', async () => {
        services.configureComponentSizeService.execute.mock.mockImplementation(
            async () => ({ configuration: configuration(), created: true })
        );

        const response = await request(app)
            .put(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: 1.2 });

        assert.strictEqual(response.status, 201);
        assert.deepStrictEqual(response.body, {
            productId,
            pizzaSizeCode: sizeId,
            price: 1.2,
            stockUnitsConsumed: null
        });
        assert.strictEqual(response.headers.location, `${baseUrl}/${sizeId}`);
        assert.deepStrictEqual(
            services.configureComponentSizeService.execute.mock.calls[0].arguments,
            [productId, sizeId, { price: 1.2 }]
        );
    });

    test('PUT updates an existing configuration and returns 200', async () => {
        services.configureComponentSizeService.execute.mock.mockImplementation(
            async () => ({
                configuration: configuration({ price: 1.5, stockUnitsConsumed: 2 }),
                created: false
            })
        );

        const response = await request(app)
            .put(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: 1.5, stockUnitsConsumed: 2 });

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.stockUnitsConsumed, 2);
    });

    test('PUT rejects a negative price with 400', async () => {
        const response = await request(app)
            .put(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: -1 });

        assert.strictEqual(response.status, 400);
        assert.strictEqual(
            services.configureComponentSizeService.execute.mock.callCount(),
            0
        );
    });

    test('PUT rejects non-integer stock units with 400', async () => {
        const response = await request(app)
            .put(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: 1, stockUnitsConsumed: 1.5 });

        assert.strictEqual(response.status, 400);
    });

    test('PUT rejects an invalid pizza size identifier with 400', async () => {
        const response = await request(app)
            .put(`${baseUrl}/abc`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: 1 });

        assert.strictEqual(response.status, 400);
    });

    test('PUT returns 400 when a business rule is violated', async () => {
        services.configureComponentSizeService.execute.mock.mockImplementation(async () => {
            throw new DomainValidationError(
                'Only products designated as pizza components can have component size configurations.'
            );
        });

        const response = await request(app)
            .put(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: 1 });

        assert.strictEqual(response.status, 400);
    });

    test('PUT returns 404 for a nonexistent product or pizza size', async () => {
        services.configureComponentSizeService.execute.mock.mockImplementation(async () => {
            throw new NotFoundError('Product not found.');
        });

        const response = await request(app)
            .put(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ price: 1 });

        assert.strictEqual(response.status, 404);
    });

    test('GET lists the configurations of a product', async () => {
        services.listComponentSizeConfigurationsService.execute.mock.mockImplementation(
            async () => [configuration()]
        );

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.count, 1);
        assert.strictEqual(response.body.componentSizeConfigurations[0].productId, productId);
    });

    test('GET returns the configuration for a pizza size', async () => {
        services.getComponentSizeConfigurationService.execute.mock.mockImplementation(
            async () => configuration()
        );

        const response = await request(app)
            .get(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.price, 1.2);
    });

    test('GET rejects an invalid product identifier with 400', async () => {
        const response = await request(app)
            .get('/api/products/not-a-uuid/size-configurations')
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 400);
    });

    test('DELETE removes a configuration and returns 204', async () => {
        services.removeComponentSizeConfigurationService.execute.mock.mockImplementation(
            async () => {}
        );

        const response = await request(app)
            .delete(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 204);
    });

    test('DELETE returns 404 for a missing configuration', async () => {
        services.removeComponentSizeConfigurationService.execute.mock.mockImplementation(
            async () => {
                throw new NotFoundError('Component size configuration not found.');
            }
        );

        const response = await request(app)
            .delete(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 404);
    });

    test('returns 401 without authentication', async () => {
        const response = await request(app).get(baseUrl);

        assert.strictEqual(response.status, 401);
    });

    test('returns 403 for users without the Manager role', async () => {
        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${otherRoleToken}`);

        assert.strictEqual(response.status, 403);
    });
});