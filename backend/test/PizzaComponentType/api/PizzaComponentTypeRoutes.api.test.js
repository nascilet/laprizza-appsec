
const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ConflictError = require('../../../src/application/errors/ConflictError');
const errorHandler = require('../../../src/presentation/middleware/error.middleware');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { signSessionToken } = require('../../helpers/session');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../../src/domain/user/Role');

const createPizzaComponentTypeRoutes = require(
    '../../../src/presentation/routes/pizzaComponentType.routes'
);

const PizzaComponentTypeController = require(
    '../../../src/presentation/controllers/PizzaComponentTypeController'
);

describe('BCK07 - Pizza Component Type API', () => {
    let app;
    let services;
    let mongoServer;
    let managerToken;
    let customerToken;
    let inactiveToken;
    let originalJwtSecret;

    const baseUrl = '/api/pizza-component-types';

    const validData = {
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const savedData = {
        code: 'TOPPING',
        ...validData
    };

    const makeType = (data = savedData) => ({
        toJSON: () => ({ ...data })
    });

    const makeError = (message, statusCode) => {
        const ErrorType = { 404: NotFoundError, 409: ConflictError }[statusCode];
        return new ErrorType(message);
    };

    const tokenFor = (userId, options = {}) => {
        return signSessionToken(
            { sub: userId.toString() },
            process.env.JWT_SECRET,
            {
                expiresIn: '1h',
                ...options
            }
        );
    };

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck07-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const otherRole = Object.values(ROLES).find(
            role => role !== 'Manager'
        );

        assert.ok(
            otherRole,
            'É necessária uma role diferente de Manager.'
        );

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'manager-bck07@example.com',
            passwordHash: 'test-hash',
            roles: ['Manager'],
            active: true,
            activatedAt: new Date()
        });

        const customer = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'customer-bck07@example.com',
            passwordHash: 'test-hash',
            roles: [otherRole],
            active: true,
            activatedAt: new Date()
        });

        const inactiveManager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'inactive-manager-bck07@example.com',
            passwordHash: 'test-hash',
            roles: ['Manager'],
            active: false
        });

        managerToken = tokenFor(manager._id);
        customerToken = tokenFor(customer._id);
        inactiveToken = tokenFor(inactiveManager._id);
    });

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
            create: { execute: mock.fn() },
            search: { execute: mock.fn() },
            getById: { execute: mock.fn() },
            update: { execute: mock.fn() },
            remove: { execute: mock.fn() }
        };

        const controller = new PizzaComponentTypeController({ createPizzaComponentTypeService: services.create, getPizzaComponentTypeByIdService: services.getById, searchPizzaComponentTypesService: services.search, updatePizzaComponentTypeService: services.update, deletePizzaComponentTypeService: services.remove });

        app = express();
        app.use(express.json());

        app.use(
            baseUrl,
            createPizzaComponentTypeRoutes(controller, createSecurity().routeGuards)
        );

        app.use(errorHandler);
    });

    test('POST creates a component type', async () => {
        services.create.execute.mock.mockImplementation(
            async () => makeType()
        );

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(validData);

        assert.strictEqual(response.status, 201);
        assert.strictEqual(response.body.name, 'Topping');
        assert.strictEqual(response.body.assemblyOrder, 4);

        assert.deepStrictEqual(
            services.create.execute.mock.calls[0].arguments,
            [validData]
        );
    });

    test('GET searches component types by name', async () => {
        services.search.execute.mock.mockImplementation(
            async () => [makeType()]
        );

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .query({ name: 'Top' });

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.length, 1);
        assert.strictEqual(response.body[0].name, 'Topping');

        assert.deepStrictEqual(
            services.search.execute.mock.calls[0].arguments,
            ['Top']
        );
    });

    test('GET returns all component types without a name filter', async () => {
        services.search.execute.mock.mockImplementation(async () => [
            makeType(),
            makeType({
                code: 'CHEESE',
                name: 'Cheese',
                assemblyOrder: 3,
                minComponents: 0,
                maxComponents: 1
            })
        ]);

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.length, 2);

        assert.deepStrictEqual(
            services.search.execute.mock.calls[0].arguments,
            [undefined]
        );
    });

    test('GET by ID returns a component type', async () => {
        services.getById.execute.mock.mockImplementation(
            async () => makeType()
        );

        const response = await request(app)
            .get(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.code, savedData.code);
        assert.strictEqual(response.body.name, 'Topping');

        assert.deepStrictEqual(
            services.getById.execute.mock.calls[0].arguments,
            [savedData.code]
        );
    });

    test('GET by ID returns 404 when not found', async () => {
        services.getById.execute.mock.mockImplementation(async () => {
            throw makeError('Component type not found.', 404);
        });

        const response = await request(app)
            .get(`${baseUrl}/CHEESE`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 404);
        assert.strictEqual(
            response.body.message,
            'Component type not found.'
        );
    });

    test('PUT updates a component type', async () => {
        const updatedData = {
            ...savedData,
            name: 'Extra Topping',
            assemblyOrder: 5,
            maxComponents: 3
        };

        services.update.execute.mock.mockImplementation(
            async () => makeType(updatedData)
        );

        const updatePayload = {
            name: 'Extra Topping',
            assemblyOrder: 5,
            minComponents: 0,
            maxComponents: 3
        };

        const response = await request(app)
            .put(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(updatePayload);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.name, 'Extra Topping');
        assert.strictEqual(response.body.assemblyOrder, 5);

        assert.deepStrictEqual(
            services.update.execute.mock.calls[0].arguments,
            [savedData.code, updatePayload]
        );
    });

    test('PUT returns 404 when component type does not exist', async () => {
        services.update.execute.mock.mockImplementation(async () => {
            throw makeError('Component type not found.', 404);
        });

        const response = await request(app)
            .put(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(validData);

        assert.strictEqual(response.status, 404);
        assert.strictEqual(
            response.body.message,
            'Component type not found.'
        );
    });

    test('DELETE removes a component type', async () => {
        services.remove.execute.mock.mockImplementation(
            async () => undefined
        );

        const response = await request(app)
            .delete(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 204);
        assert.strictEqual(response.text, '');

        assert.deepStrictEqual(
            services.remove.execute.mock.calls[0].arguments,
            [savedData.code]
        );
    });

    test('POST returns 409 for duplicate assembly order', async () => {
        services.create.execute.mock.mockImplementation(async () => {
            throw makeError('Assembly order already exists.', 409);
        });

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(validData);

        assert.strictEqual(response.status, 409);
        assert.strictEqual(
            response.body.message,
            'Assembly order already exists.'
        );
    });

    test('DELETE returns 409 when component type is referenced', async () => {
        services.remove.execute.mock.mockImplementation(async () => {
            throw makeError('Component type is in use.', 409);
        });

        const response = await request(app)
            .delete(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 409);
        assert.strictEqual(
            response.body.message,
            'Component type is in use.'
        );
    });

    test('POST does not expose unexpected internal errors (WEB04)', async () => {
        services.create.execute.mock.mockImplementation(async () => {
            throw new Error('Unexpected database error.');
        });

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send(validData);

        assert.strictEqual(response.status, 500);
        assert.strictEqual(
            response.body.message,
            'Ocorreu um erro interno no servidor.'
        );
    });

    test('GET returns 401 without token', async () => {
        const response = await request(app)
            .get(baseUrl);

        assert.strictEqual(response.status, 401);
        assert.strictEqual(
            response.body.message,
            'Sessão inválida ou expirada.'
        );

        assert.strictEqual(
            services.search.execute.mock.callCount(),
            0
        );
    });

    test('GET returns 401 with invalid token', async () => {
        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', 'laprizza_session=invalid-token');

        assert.strictEqual(response.status, 401);
        assert.strictEqual(
            response.body.message,
            'Sessão inválida ou expirada.'
        );

        assert.strictEqual(
            services.search.execute.mock.callCount(),
            0
        );
    });

    test('GET returns 401 with expired token', async () => {
        const expiredToken = signSessionToken(
            { sub: new mongoose.Types.ObjectId().toString() },
            process.env.JWT_SECRET,
            { expiresIn: -1 }
        );

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${expiredToken}`);

        assert.strictEqual(response.status, 401);
        assert.strictEqual(
            response.body.message,
            'Sessão inválida ou expirada.'
        );

        assert.strictEqual(
            services.search.execute.mock.callCount(),
            0
        );
    });

    test('GET returns 401 for nonexistent user', async () => {
        const nonexistentUserId = new mongoose.Types.ObjectId();

        const response = await request(app)
            .get(baseUrl)
            .set(
                'Cookie',
                `laprizza_session=${tokenFor(nonexistentUserId)}`
            );

        assert.strictEqual(response.status, 401);
        assert.strictEqual(
            response.body.message,
            'Utilizador inexistente ou inativo.'
        );

        assert.strictEqual(
            services.search.execute.mock.callCount(),
            0
        );
    });

    test('GET returns 401 for inactive user', async () => {
        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${inactiveToken}`);

        assert.strictEqual(response.status, 401);
        assert.strictEqual(
            response.body.message,
            'Utilizador inexistente ou inativo.'
        );

        assert.strictEqual(
            services.search.execute.mock.callCount(),
            0
        );
    });

    test('GET returns 403 for non-Manager', async () => {
        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${customerToken}`);

        assert.strictEqual(response.status, 403);
        assert.strictEqual(
            response.body.message,
            'Não tens permissões para executar esta operação.'
        );

        assert.strictEqual(
            services.search.execute.mock.callCount(),
            0
        );
    });

    test('POST returns 403 for non-Manager', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${customerToken}`)
            .send(validData);

        assert.strictEqual(response.status, 403);

        assert.strictEqual(
            services.create.execute.mock.callCount(),
            0
        );
    });

    test('PUT returns 403 for non-Manager', async () => {
        const response = await request(app)
            .put(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${customerToken}`)
            .send(validData);

        assert.strictEqual(response.status, 403);

        assert.strictEqual(
            services.update.execute.mock.callCount(),
            0
        );
    });

    test('DELETE returns 403 for non-Manager', async () => {
        const response = await request(app)
            .delete(`${baseUrl}/${savedData.code}`)
            .set('Cookie', `laprizza_session=${customerToken}`);

        assert.strictEqual(response.status, 403);

        assert.strictEqual(
            services.remove.execute.mock.callCount(),
            0
        );
    });
});
