
'use strict';

const {
    describe,
    test,
    before,
    beforeEach,
    after
} = require('node:test');

const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const { randomUUID } = require('node:crypto');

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

const Product = require(
    '../../../src/domain/product/Product'
);

const MongoProductRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductRepository'
);

const SearchProductsService = require(
    '../../../src/application/product/SearchProductsService'
);

const GetProductStockService = require(
    '../../../src/application/stock/GetProductStockService'
);

const SearchStockService = require(
    '../../../src/application/stock/SearchStockService'
);

const IncreaseStockService = require(
    '../../../src/application/stock/IncreaseStockService'
);

const DecreaseStockService = require(
    '../../../src/application/stock/DecreaseStockService'
);

const StockController = require(
    '../../../src/presentation/controllers/StockController'
);

const createStockRouter = require(
    '../../../src/presentation/routes/stock.routes'
);

const errorHandler = require(
    '../../../src/presentation/middleware/error.middleware'
);

describe('BCK09 - Stock API Integration', () => {
    const baseUrl = '/api/stock';

    let mongoServer;
    let app;
    let repository;
    let managerToken;
    let customerToken;
    let originalJwtSecret;

    function makeProduct(overrides = {}) {
        return new Product({
            id: randomUUID(),
            name: 'Mozzarella',
            description: 'Queijo mozzarella',
            categoryCode: 'category-1',
            allergenCodes: [],
            isSellable: false,
            sellingInformation: null,
            stockInformation: { stockUnits: 20 },
            pizzaComponentTypeCode: 'cheese-type',
            active: true,
            defaultPizzaConfiguration: null,
            ...overrides
        });
    }

    async function createProduct(overrides = {}) {
        const product = makeProduct(overrides);
        return repository.create(product);
    }

    async function getPersistedStock(productId) {
        const document = await ProductModel.findById(productId);

        assert.ok(document, `Product ${productId} should exist`);

        return document.stockInformation?.stockUnits;
    }

    function managerRequest(method, path) {
        return request(app)[method](path)
            .set('Cookie', `laprizza_session=${managerToken}`);
    }

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;

        process.env.JWT_SECRET =
            'bck09-stock-api-integration-test-secret';

        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        await Promise.all([
            UserModel.init(),
            ProductModel.init()
        ]);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'manager-bck09-integration@example.com',
            passwordHash: 'test-hash',
            roles: ['Manager'],
            active: true,
            activatedAt: new Date()
        });

        const customer = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'customer-bck09-integration@example.com',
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

        repository = new MongoProductRepository();

        const searchProductsService =
            new SearchProductsService(repository);

        const services = {
            getById: new GetProductStockService(repository),
            search: new SearchStockService(searchProductsService),
            increase: new IncreaseStockService(repository),
            decrease: new DecreaseStockService(repository)
        };

        const controller = new StockController({ getProductStockService: services.getById, searchStockService: services.search, increaseStockService: services.increase, decreaseStockService: services.decrease });

        app = express();
        app.use(express.json());

        app.use(baseUrl, createStockRouter(controller, createSecurity().routeGuards));

        app.use(errorHandler);
    }, { timeout: 120000 });

    beforeEach(async () => {
        await ProductModel.deleteMany({});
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

    describe('GET - Stock by ID', () => {
        test('returns persisted stock information', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'get',
                `${baseUrl}/${product.id}`
            );

            assert.equal(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.deepEqual(response.body, {
                productId: product.id,
                productName: 'Mozzarella',
                stockUnits: 20,
                measurementUnit: 'UNIT'
            });
        });

        test('returns products with zero stock', async () => {
            const product = await createProduct({
                stockInformation: { stockUnits: 0 }
            });

            const response = await managerRequest(
                'get',
                `${baseUrl}/${product.id}`
            );

            assert.equal(response.status, 200);
            assert.equal(response.body.stockUnits, 0);
        });

        test('returns 404 for a nonexistent product', async () => {
            const response = await managerRequest(
                'get',
                `${baseUrl}/${randomUUID()}`
            );

            assert.equal(response.status, 404);
        });

        test('rejects products without stock control', async () => {
            const product = await createProduct({
                stockInformation: null
            });

            const response = await managerRequest(
                'get',
                `${baseUrl}/${product.id}`
            );

            assert.equal(response.status, 400);
        });

        test('rejects invalid product identifiers', async () => {
            const response = await managerRequest(
                'get',
                `${baseUrl}/invalid-id`
            );

            assert.equal(response.status, 400);
        });
    });

    describe('GET - Search stock', () => {
        test('returns only stock-controlled products', async () => {
            const controlled = await createProduct();

            await createProduct({
                name: 'Produto sem controlo',
                stockInformation: null
            });

            const response = await managerRequest(
                'get',
                baseUrl
            );

            assert.equal(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.equal(response.body.length, 1);
            assert.equal(response.body[0].productId, controlled.id);
            assert.equal(response.body[0].stockUnits, 20);
        });

        test('includes products with zero stock', async () => {
            await createProduct({
                stockInformation: { stockUnits: 0 }
            });

            const response = await managerRequest(
                'get',
                baseUrl
            );

            assert.equal(response.status, 200);
            assert.equal(response.body.length, 1);
            assert.equal(response.body[0].stockUnits, 0);
        });

        test('filters stock by product name', async () => {
            await createProduct({
                name: 'Mozzarella'
            });

            await createProduct({
                name: 'Tomate'
            });

            const response = await managerRequest(
                'get',
                baseUrl
            ).query({
                name: 'mozza'
            });

            assert.equal(response.status, 200);
            assert.equal(response.body.length, 1);
            assert.equal(response.body[0].productName, 'Mozzarella');
        });

        test('supports pagination', async () => {
            await createProduct({ name: 'Alpha' });
            await createProduct({ name: 'Beta' });
            await createProduct({ name: 'Gamma' });

            const response = await managerRequest(
                'get',
                baseUrl
            ).query({
                limit: '1',
                skip: '1'
            });

            assert.equal(response.status, 200);
            assert.equal(response.body.length, 1);
            assert.equal(response.body[0].productName, 'Beta');
        });

        test('returns an empty array when nothing matches', async () => {
            await createProduct();

            const response = await managerRequest(
                'get',
                baseUrl
            ).query({
                name: 'NonexistentProduct'
            });

            assert.equal(response.status, 200);
            assert.deepEqual(response.body, []);
        });

        test('rejects stockControlled=false', async () => {
            const response = await managerRequest(
                'get',
                baseUrl
            ).query({
                stockControlled: 'false'
            });

            assert.equal(response.status, 400);
        });

        test('rejects invalid pagination', async () => {
            const response = await managerRequest(
                'get',
                baseUrl
            ).query({
                limit: '0'
            });

            assert.equal(response.status, 400);
        });
    });

    describe('PATCH - Increase stock', () => {
        test('increases stock and persists the result', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: 5
            });

            assert.equal(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.deepEqual(response.body, {
                productId: product.id,
                productName: 'Mozzarella',
                stockUnits: 25,
                measurementUnit: 'UNIT'
            });

            assert.equal(await getPersistedStock(product.id), 25);
        });

        test('increases stock from zero', async () => {
            const product = await createProduct({
                stockInformation: { stockUnits: 0 }
            });

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: 3
            });

            assert.equal(response.status, 200);
            assert.equal(response.body.stockUnits, 3);
            assert.equal(await getPersistedStock(product.id), 3);
        });

        test('rejects a nonexistent product', async () => {
            const response = await managerRequest(
                'patch',
                `${baseUrl}/${randomUUID()}/increase`
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 404);
        });

        test('rejects products without stock control', async () => {
            const product = await createProduct({
                stockInformation: null
            });

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 400);
        });

        test('rejects zero quantity without changing stock', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: 0
            });

            assert.equal(response.status, 400);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('rejects negative quantity', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: -1
            });

            assert.equal(response.status, 400);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('rejects decimal quantity', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: 1.5
            });

            assert.equal(response.status, 400);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('rejects string quantity', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: '5'
            });

            assert.equal(response.status, 400);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('rejects missing quantity', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({});

            assert.equal(response.status, 400);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('rejects stock overflow', async () => {
            const product = await createProduct({
                stockInformation: {
                    stockUnits: Number.MAX_SAFE_INTEGER
                }
            });

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/increase`
            ).send({
                quantity: 1
            });

            assert.equal(response.status, 409);
            assert.equal(
                await getPersistedStock(product.id),
                Number.MAX_SAFE_INTEGER
            );
        });
    });

    describe('PATCH - Decrease stock', () => {
        test('decreases stock and persists the result', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/decrease`
            ).send({
                quantity: 7
            });

            assert.equal(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.deepEqual(response.body, {
                productId: product.id,
                productName: 'Mozzarella',
                stockUnits: 13,
                measurementUnit: 'UNIT'
            });

            assert.equal(await getPersistedStock(product.id), 13);
        });

        test('allows stock to reach zero', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/decrease`
            ).send({
                quantity: 20
            });

            assert.equal(response.status, 200);
            assert.equal(response.body.stockUnits, 0);
            assert.equal(await getPersistedStock(product.id), 0);
        });

        test('rejects insufficient stock without modifying MongoDB', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/decrease`
            ).send({
                quantity: 21
            });

            assert.equal(response.status, 409);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('rejects a nonexistent product', async () => {
            const response = await managerRequest(
                'patch',
                `${baseUrl}/${randomUUID()}/decrease`
            ).send({
                quantity: 1
            });

            assert.equal(response.status, 404);
        });

        test('rejects products without stock control', async () => {
            const product = await createProduct({
                stockInformation: null
            });

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${product.id}/decrease`
            ).send({
                quantity: 1
            });

            assert.equal(response.status, 400);
        });

        test('rejects invalid quantities', async () => {
            const product = await createProduct();

            for (const quantity of [0, -1, 1.5, '2']) {
                const response = await managerRequest(
                    'patch',
                    `${baseUrl}/${product.id}/decrease`
                ).send({
                    quantity
                });

                assert.equal(response.status, 400);
            }

            assert.equal(await getPersistedStock(product.id), 20);
        });
    });

    describe('Concurrent HTTP requests', () => {
        test('preserves all concurrent stock increases', async () => {
            const product = await createProduct({
                stockInformation: { stockUnits: 0 }
            });

            const responses = await Promise.all(
                Array.from(
                    { length: 10 },
                    () => managerRequest(
                        'patch',
                        `${baseUrl}/${product.id}/increase`
                    ).send({
                        quantity: 1
                    })
                )
            );

            assert.ok(
                responses.every(response => response.status === 200)
            );

            assert.equal(await getPersistedStock(product.id), 10);
        });

        test('prevents concurrent requests from making stock negative', async () => {
            const product = await createProduct({
                stockInformation: { stockUnits: 3 }
            });

            const responses = await Promise.all(
                Array.from(
                    { length: 6 },
                    () => managerRequest(
                        'patch',
                        `${baseUrl}/${product.id}/decrease`
                    ).send({
                        quantity: 1
                    })
                )
            );

            const successes = responses.filter(
                response => response.status === 200
            );

            const conflicts = responses.filter(
                response => response.status === 409
            );

            assert.equal(successes.length, 3);
            assert.equal(conflicts.length, 3);
            assert.equal(await getPersistedStock(product.id), 0);
        });
    });

    describe('Authentication and Authorization', () => {
        test('rejects unauthenticated requests', async () => {
            const response = await request(app)
                .get(baseUrl);

            assert.equal(response.status, 401);
        });

        test('rejects invalid JWT tokens', async () => {
            const response = await request(app)
                .get(baseUrl)
                .set('Cookie', 'laprizza_session=invalid-token');

            assert.equal(response.status, 401);
        });

        test('rejects Customer users', async () => {
            const product = await createProduct();

            const response = await request(app)
                .patch(`${baseUrl}/${product.id}/increase`)
                .set(
                    'Cookie',
                    `laprizza_session=${customerToken}`
                )
                .send({
                    quantity: 5
                });

            assert.equal(response.status, 403);
            assert.equal(await getPersistedStock(product.id), 20);
        });

        test('allows Manager users', async () => {
            const product = await createProduct();

            const response = await managerRequest(
                'get',
                `${baseUrl}/${product.id}`
            );

            assert.equal(response.status, 200);
        });
    });
});
