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
const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ConflictError = require('../../../src/application/errors/ConflictError');
const PizzaSizeController = require(
    '../../../src/presentation/controllers/PizzaSizeController'
);
const createPizzaSizeRoutes = require(
    '../../../src/presentation/routes/pizzaSize.routes'
);
const errorHandler = require('../../../src/presentation/middleware/error.middleware');

describe('BCK06 - Pizza Size API', () => {
    const baseUrl = '/api/pizza-sizes';
    const sizeId = 'MEDIUM';

    let mongoServer;
    let originalJwtSecret;
    let managerToken;
    let otherRoleToken;
    let services;
    let app;

    const tokenFor = userId =>
        signSessionToken({ sub: userId.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck06-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const otherRole = Object.values(ROLES).find(role => role !== ROLES.MANAGER);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'manager-bck06@example.com',
            passwordHash: 'test-hash',
            roles: [ROLES.MANAGER],
            active: true,
            activatedAt: new Date()
        });

        const other = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'other-bck06@example.com',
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
            createPizzaSizeService: { execute: mock.fn() },
            getPizzaSizeByIdService: { execute: mock.fn() },
            searchPizzaSizesService: { execute: mock.fn() },
            updatePizzaSizeService: { execute: mock.fn() },
            deletePizzaSizeService: { execute: mock.fn() }
        };

        app = express();
        app.use(express.json());
        app.use('/api', createPizzaSizeRoutes(new PizzaSizeController(services), createSecurity().routeGuards));
        app.use(errorHandler);
    });

    test('POST creates a pizza size and returns 201', async () => {
        services.createPizzaSizeService.execute.mock.mockImplementation(
            async () => new PizzaSize({ code: sizeId, name: 'Medium' })
        );

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Medium' });

        assert.strictEqual(response.status, 201);
        assert.deepStrictEqual(response.body, { code: sizeId, name: 'Medium' });
        assert.strictEqual(response.headers.location, `${baseUrl}/${sizeId}`);
    });

    test('POST rejects a missing name with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({});

        assert.strictEqual(response.status, 400);
        assert.strictEqual(services.createPizzaSizeService.execute.mock.callCount(), 0);
    });

    test('POST rejects unknown fields with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Medium', price: 10 });

        assert.strictEqual(response.status, 400);
    });

    test('POST returns 409 for a duplicated name', async () => {
        services.createPizzaSizeService.execute.mock.mockImplementation(async () => {
            throw new ConflictError('Duplicated');
        });

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Medium' });

        assert.strictEqual(response.status, 409);
    });

    test('GET lists pizza sizes with a name filter', async () => {
        services.searchPizzaSizesService.execute.mock.mockImplementation(
            async () => [new PizzaSize({ code: sizeId, name: 'Small' })]
        );

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .query({ name: 'Sma' });

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.count, 1);
        assert.deepStrictEqual(
            services.searchPizzaSizesService.execute.mock.calls[0].arguments,
            ['Sma']
        );
    });

    test('GET by ID returns 404 for a nonexistent pizza size', async () => {
        services.getPizzaSizeByIdService.execute.mock.mockImplementation(async () => {
            throw new NotFoundError('Not found');
        });

        const response = await request(app)
            .get(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 404);
    });

    test('GET by ID rejects an invalid identifier with 400', async () => {
        const response = await request(app)
            .get(`${baseUrl}/abc`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 400);
    });

    test('PATCH renames a pizza size', async () => {
        services.updatePizzaSizeService.execute.mock.mockImplementation(
            async () => new PizzaSize({ code: sizeId, name: 'Média' })
        );

        const response = await request(app)
            .patch(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Média' });

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.name, 'Média');
    });

    test('DELETE returns 204 for an unreferenced pizza size', async () => {
        services.deletePizzaSizeService.execute.mock.mockImplementation(async () => {});

        const response = await request(app)
            .delete(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 204);
    });

    test('DELETE returns 409 for a referenced pizza size', async () => {
        services.deletePizzaSizeService.execute.mock.mockImplementation(async () => {
            throw new ConflictError('Referenced');
        });

        const response = await request(app)
            .delete(`${baseUrl}/${sizeId}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 409);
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