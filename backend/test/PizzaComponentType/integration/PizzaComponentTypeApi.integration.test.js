
const {
    describe,
    test,
    before,
    after,
    beforeEach
} = require('node:test');

const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { signSessionToken } = require('../../helpers/session');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require(
    '../../../src/infrastructure/database/models/UserModel'
);

const ProductModel = require(
    '../../../src/infrastructure/database/models/ProductModel'
);

const PizzaComponentTypeModel = require(
    '../../../src/infrastructure/database/models/PizzaComponentTypeModel'
);

const MongoPizzaComponentTypeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaComponentTypeRepository'
);

const CreatePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/CreatePizzaComponentTypeService'
);

const GetPizzaComponentTypeByIdService = require(
    '../../../src/application/pizzaComponentType/GetPizzaComponentTypeByIdService'
);

const SearchPizzaComponentTypesService = require(
    '../../../src/application/pizzaComponentType/SearchPizzaComponentTypesService'
);

const UpdatePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/UpdatePizzaComponentTypeService'
);

const DeletePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/DeletePizzaComponentTypeService'
);

const PizzaComponentTypeController = require(
    '../../../src/presentation/controllers/PizzaComponentTypeController'
);

const createPizzaComponentTypeRoutes = require(
    '../../../src/presentation/routes/pizzaComponentType.routes'
);

const errorHandler = require(
    '../../../src/presentation/middleware/error.middleware'
);

describe('BCK07 - Pizza Component Type API Integration', () => {
    const baseUrl = '/api/pizza-component-types';

    let mongoServer;
    let app;
    let managerToken;
    let customerToken;
    let originalJwtSecret;

    const validData = {
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const cheeseData = {
        name: 'Cheese',
        assemblyOrder: 3,
        minComponents: 0,
        maxComponents: 1
    };

    function managerRequest(method, path) {
        return request(app)[method](path)
            .set('Cookie', `laprizza_session=${managerToken}`);
    }

    async function createType(data = validData) {
        const response = await managerRequest('post', baseUrl)
            .send(data);

        assert.strictEqual(
            response.status,
            201,
            JSON.stringify(response.body)
        );

        assert.ok(response.body.code);

        return response.body;
    }

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck07-integration-test-secret';

        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        await Promise.all([
            UserModel.init(),
            ProductModel.init(),
            PizzaComponentTypeModel.init()
        ]);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'manager-bck07-integration@example.com',
            passwordHash: 'test-hash',
            roles: ['Manager'],
            active: true,
            activatedAt: new Date()
        });

        const customer = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'customer-bck07-integration@example.com',
            passwordHash: 'test-hash',
            roles: ['Customer'],
            active: true,
            activatedAt: new Date()
        });

        managerToken = signSessionToken(
            { sub: manager._id.toString() },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        customerToken = signSessionToken(
            { sub: customer._id.toString() },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        const repository =
            new MongoPizzaComponentTypeRepository();

        const services = {
            create: new CreatePizzaComponentTypeService(repository),
            getById: new GetPizzaComponentTypeByIdService(repository),
            search: new SearchPizzaComponentTypesService(repository),
            update: new UpdatePizzaComponentTypeService(repository),
            remove: new DeletePizzaComponentTypeService(repository)
        };

        const controller =
            new PizzaComponentTypeController({ createPizzaComponentTypeService: services.create, getPizzaComponentTypeByIdService: services.getById, searchPizzaComponentTypesService: services.search, updatePizzaComponentTypeService: services.update, deletePizzaComponentTypeService: services.remove });

        app = express();
        app.use(express.json());

        app.use(
            baseUrl,
            createPizzaComponentTypeRoutes(controller, createSecurity().routeGuards)
        );

        app.use(errorHandler);
    }, { timeout: 120000 });

    beforeEach(async () => {
        // Keep the users: their sessions are reused across tests.
        await ProductModel.deleteMany({});
        await PizzaComponentTypeModel.deleteMany({});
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
    }, { timeout: 30000 });

    describe('POST - Create', () => {
        test('creates and persists a component type', async () => {
            const created = await createType();

            assert.strictEqual(created.name, 'Topping');
            assert.strictEqual(created.assemblyOrder, 4);
            assert.strictEqual(created.minComponents, 0);
            assert.strictEqual(created.maxComponents, null);

            const document =
                await PizzaComponentTypeModel.findById(created.code);

            assert.ok(document);
            assert.strictEqual(document.name, 'Topping');
            assert.strictEqual(document.assemblyOrder, 4);
            assert.strictEqual(document.maxComponents, null);
        });

        test('rejects duplicate assembly orders', async () => {
            await createType(validData);

            const response = await managerRequest('post', baseUrl)
                .send({
                    ...cheeseData,
                    assemblyOrder: 4
                });

            assert.strictEqual(response.status, 409);

            const count =
                await PizzaComponentTypeModel.countDocuments();

            assert.strictEqual(count, 1);
        });

        test('rejects invalid cardinalities without persisting', async () => {
            const response = await managerRequest('post', baseUrl)
                .send({
                    name: 'Invalid Type',
                    assemblyOrder: 8,
                    minComponents: 3,
                    maxComponents: 1
                });

            assert.strictEqual(response.status, 400);

            const count =
                await PizzaComponentTypeModel.countDocuments();

            assert.strictEqual(count, 0);
        });
    });

    describe('GET - Search', () => {
        test('returns types persisted in MongoDB', async () => {
            await createType(validData);
            await createType(cheeseData);

            const response = await managerRequest('get', baseUrl);

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.length, 2);

            const names = response.body.map(type => type.name);

            assert.ok(names.includes('Topping'));
            assert.ok(names.includes('Cheese'));
        });

        test('filters persisted types by name', async () => {
            await createType(validData);
            await createType(cheeseData);

            const response = await managerRequest('get', baseUrl)
                .query({ name: 'top' });

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.length, 1);
            assert.strictEqual(response.body[0].name, 'Topping');
        });
    });

    describe('GET - By ID', () => {
        test('retrieves a previously persisted type', async () => {
            const created = await createType();

            const response = await managerRequest(
                'get',
                `${baseUrl}/${created.code}`
            );

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.code, created.code);
            assert.strictEqual(response.body.name, 'Topping');
        });

        test('returns 404 for a nonexistent type', async () => {
            const missingId = 'MISSING_TYPE';

            const response = await managerRequest(
                'get',
                `${baseUrl}/${missingId}`
            );

            assert.strictEqual(response.status, 404);
        });
    });

    describe('PUT - Update', () => {
        test('updates and persists component type changes', async () => {
            const created = await createType();

            const updates = {
                name: 'Extra Toppings',
                assemblyOrder: 5,
                minComponents: 1,
                maxComponents: 3
            };

            const response = await managerRequest(
                'put',
                `${baseUrl}/${created.code}`
            ).send(updates);

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.strictEqual(response.body.code, created.code);
            assert.strictEqual(response.body.name, 'Extra Toppings');
            assert.strictEqual(response.body.assemblyOrder, 5);

            const document =
                await PizzaComponentTypeModel.findById(created.code);

            assert.ok(document);
            assert.strictEqual(document.name, 'Extra Toppings');
            assert.strictEqual(document.assemblyOrder, 5);
            assert.strictEqual(document.minComponents, 1);
            assert.strictEqual(document.maxComponents, 3);
        });

        test('rejects duplicate assembly order on update', async () => {
            const topping = await createType(validData);
            await createType(cheeseData);

            const response = await managerRequest(
                'put',
                `${baseUrl}/${topping.code}`
            ).send({ assemblyOrder: 3 });

            assert.strictEqual(response.status, 409);

            const document =
                await PizzaComponentTypeModel.findById(topping.code);

            assert.ok(document);
            assert.strictEqual(document.assemblyOrder, 4);
        });

        test('does not persist an invalid update', async () => {
            const created = await createType();

            const response = await managerRequest(
                'put',
                `${baseUrl}/${created.code}`
            ).send({
                minComponents: 5,
                maxComponents: 2
            });

            assert.strictEqual(response.status, 400);

            const document =
                await PizzaComponentTypeModel.findById(created.code);

            assert.ok(document);
            assert.strictEqual(document.minComponents, 0);
            assert.strictEqual(document.maxComponents, null);
        });
    });

    describe('DELETE - Remove', () => {
        test('deletes a type from MongoDB', async () => {
            const created = await createType();

            const response = await managerRequest(
                'delete',
                `${baseUrl}/${created.code}`
            );

            assert.strictEqual(response.status, 204);

            const document =
                await PizzaComponentTypeModel.findById(created.code);

            assert.strictEqual(document, null);

            const getResponse = await managerRequest(
                'get',
                `${baseUrl}/${created.code}`
            );

            assert.strictEqual(getResponse.status, 404);
        });

        test('returns 404 for a nonexistent type', async () => {
            const missingId = 'MISSING_TYPE';

            const response = await managerRequest(
                'delete',
                `${baseUrl}/${missingId}`
            );

            assert.strictEqual(response.status, 404);
        });

        test('rejects deletion of a type referenced by a product', async () => {
            const created = await createType();

            const product = await ProductModel.create({
                _id: 'product-bck07-integration-001',
                name: 'Mozzarella',
                description: 'Mozzarella cheese for pizzas',
                categoryCode: 'category-bck07-integration',
                allergenCodes: [],
                isSellable: false,
                sellingInformation: null,
                stockInformation: null,
                pizzaComponentTypeCode: created.code,
                active: true,
                defaultPizzaConfiguration: null
            });

            assert.strictEqual(
                product.pizzaComponentTypeCode,
                created.code
            );

            const response = await managerRequest(
                'delete',
                `${baseUrl}/${created.code}`
            );

            assert.strictEqual(
                response.status,
                409,
                JSON.stringify(response.body)
            );

            const persistedType =
                await PizzaComponentTypeModel.findById(created.code);

            assert.ok(
                persistedType,
                'Referenced component type must not be deleted'
            );

            const persistedProduct =
                await ProductModel.findById(product._id);

            assert.ok(persistedProduct);

            assert.strictEqual(
                persistedProduct.pizzaComponentTypeCode,
                created.code
            );

            const getResponse = await managerRequest(
                'get',
                `${baseUrl}/${created.code}`
            );

            assert.strictEqual(getResponse.status, 200);
            assert.strictEqual(getResponse.body.code, created.code);
        });
    });

    describe('Authentication and Authorization', () => {
        test('rejects requests without authentication', async () => {
            const response = await request(app).get(baseUrl);

            assert.strictEqual(response.status, 401);
        });

        test('rejects invalid authentication tokens', async () => {
            const response = await request(app)
                .get(baseUrl)
                .set('Cookie', 'laprizza_session=invalid-token');

            assert.strictEqual(response.status, 401);
        });

        test('rejects non-Manager users', async () => {
            const response = await request(app)
                .post(baseUrl)
                .set('Cookie', `laprizza_session=${customerToken}`)
                .send(validData);

            assert.strictEqual(response.status, 403);

            const count =
                await PizzaComponentTypeModel.countDocuments();

            assert.strictEqual(count, 0);
        });
    });
});
