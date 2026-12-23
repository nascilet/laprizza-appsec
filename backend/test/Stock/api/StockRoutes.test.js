
const {
    describe,
    test,
    before,
    beforeEach,
    after
} = require('node:test');

const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const ValidationError = require('../../../src/application/errors/ValidationError.js');
const NotFoundError = require('../../../src/application/errors/NotFoundError.js');
const ConflictError = require('../../../src/application/errors/ConflictError.js');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { signSessionToken } = require('../../helpers/session');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require(
    '../../../src/infrastructure/database/models/UserModel'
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

const PRODUCT_ID = '123e4567-e89b-42d3-a456-426614174001';
const MISSING_PRODUCT_ID = '123e4567-e89b-42d3-a456-426614174099';

function makeStock(overrides = {}) {
    return {
        productId: PRODUCT_ID,
        productName: 'Mozzarella',
        stockUnits: 20,
        ...overrides
    };
}

function makeServices() {
    const calls = {
        getById: [],
        search: [],
        increase: [],
        decrease: []
    };

    const services = {
        getById: {
            async execute(productId) {
                calls.getById.push(productId);
                return makeStock({ productId });
            }
        },

        search: {
            async execute(filters) {
                calls.search.push(filters);
                return [makeStock()];
            }
        },

        increase: {
            async execute(productId, quantity) {
                calls.increase.push({ productId, quantity });

                return makeStock({
                    productId,
                    stockUnits: 20 + quantity
                });
            }
        },

        decrease: {
            async execute(productId, quantity) {
                calls.decrease.push({ productId, quantity });

                return makeStock({
                    productId,
                    stockUnits: 20 - quantity
                });
            }
        }
    };

    return { services, calls };
}

function createApp(services) {
    const app = express();

    app.use(express.json());

    const controller = new StockController({ getProductStockService: services.getById, searchStockService: services.search, increaseStockService: services.increase, decreaseStockService: services.decrease });

    app.use('/api/stock', createStockRouter(controller, createSecurity().routeGuards));

    app.use(errorHandler);

    return app;
}

describe('BCK09 - Stock Routes', () => {
    let app;
    let services;
    let calls;

    let mongoServer;
    let previousJwtSecret;

    let managerId;
    let customerId;

    function managerToken() {
        return signSessionToken(
            { sub: managerId.toString() },
            process.env.JWT_SECRET
        );
    }

    function customerToken() {
        return signSessionToken(
            { sub: customerId.toString() },
            process.env.JWT_SECRET
        );
    }

    function authenticatedRequest(method, path) {
        return request(app)[method](path).set(
            'Cookie',
            `laprizza_session=${managerToken()}`
        );
    }

    before(async () => {
        previousJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck09-stock-routes-test-secret';

        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        managerId = require('node:crypto').randomUUID();
        customerId = require('node:crypto').randomUUID();

        await UserModel.collection.insertMany([
            {
                _id: managerId,
                email: 'manager-bck09-routes@test.local',
                roles: ['Manager'],
                active: true
            },
            {
                _id: customerId,
                email: 'customer-bck09-routes@test.local',
                roles: ['Customer'],
                active: true
            }
        ]);
    }, { timeout: 120000 });

    beforeEach(() => {
        const dependencies = makeServices();

        services = dependencies.services;
        calls = dependencies.calls;

        app = createApp(services);
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }

        if (previousJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = previousJwtSecret;
        }
    }, { timeout: 30000 });

    describe('GET /api/stock', () => {
        test('returns stock-controlled products', async () => {
            const response = await authenticatedRequest(
                'get',
                '/api/stock'
            );

            assert.equal(response.status, 200);

            assert.deepEqual(response.body, [
                makeStock()
            ]);

            assert.equal(calls.search.length, 1);
        });

        test('passes search filters to the service', async () => {
            const response = await authenticatedRequest(
                'get',
                '/api/stock'
            ).query({
                name: 'Mozzarella'
            });

            assert.equal(response.status, 200);
            assert.equal(calls.search.length, 1);
            assert.equal(calls.search[0].name, 'Mozzarella');
        });

        test('returns an empty list when no stock matches', async () => {
            services.search.execute = async (filters) => {
                calls.search.push(filters);
                return [];
            };

            const response = await authenticatedRequest(
                'get',
                '/api/stock'
            );

            assert.equal(response.status, 200);
            assert.deepEqual(response.body, []);
        });

        test('rejects stockControlled=false', async () => {
            const response = await authenticatedRequest(
                'get',
                '/api/stock'
            ).query({
                stockControlled: 'false'
            });

            assert.equal(response.status, 400);
            assert.equal(calls.search.length, 0);
        });

        test('rejects invalid pagination', async () => {
            const response = await authenticatedRequest(
                'get',
                '/api/stock'
            ).query({
                limit: '-1'
            });

            assert.equal(response.status, 400);
            assert.equal(calls.search.length, 0);
        });
    });

    describe('GET /api/stock/:productId', () => {
        test('gets stock by product UUID', async () => {
            const response = await authenticatedRequest(
                'get',
                `/api/stock/${PRODUCT_ID}`
            );

            assert.equal(response.status, 200);
            assert.deepEqual(response.body, makeStock());
            assert.deepEqual(calls.getById, [PRODUCT_ID]);
        });

        test('returns stock with zero units', async () => {
            services.getById.execute = async (productId) => {
                calls.getById.push(productId);

                return makeStock({
                    productId,
                    stockUnits: 0
                });
            };

            const response = await authenticatedRequest(
                'get',
                `/api/stock/${PRODUCT_ID}`
            );

            assert.equal(response.status, 200);
            assert.equal(response.body.stockUnits, 0);
        });

        test('rejects an invalid product UUID', async () => {
            const response = await authenticatedRequest(
                'get',
                '/api/stock/invalid-id'
            );

            assert.equal(response.status, 400);
            assert.equal(calls.getById.length, 0);
        });

        test('returns 404 for a missing product', async () => {
            services.getById.execute = async () => {
                const error = new NotFoundError('Product not found.');
                throw error;
            };

            const response = await authenticatedRequest(
                'get',
                `/api/stock/${MISSING_PRODUCT_ID}`
            );

            assert.equal(response.status, 404);
            assert.equal(
                response.body.message,
                'Product not found.'
            );
        });

        test('returns 400 for a product without stock control', async () => {
            services.getById.execute = async () => {
                const error = new ValidationError(
                    'Product is not stock-controlled.'
                );
                throw error;
            };

            const response = await authenticatedRequest(
                'get',
                `/api/stock/${PRODUCT_ID}`
            );

            assert.equal(response.status, 400);
            assert.equal(
                response.body.message,
                'Product is not stock-controlled.'
            );
        });
    });

    describe('PATCH /api/stock/:productId/increase', () => {
        test('increases stock', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 200);

            assert.deepEqual(
                response.body,
                makeStock({ stockUnits: 25 })
            );

            assert.deepEqual(calls.increase, [
                {
                    productId: PRODUCT_ID,
                    quantity: 5
                }
            ]);
        });

        test('rejects zero quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({
                quantity: 0
            });

            assert.equal(response.status, 400);
            assert.equal(calls.increase.length, 0);
        });

        test('rejects negative quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({
                quantity: -5
            });

            assert.equal(response.status, 400);
            assert.equal(calls.increase.length, 0);
        });

        test('rejects decimal quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({
                quantity: 2.5
            });

            assert.equal(response.status, 400);
            assert.equal(calls.increase.length, 0);
        });

        test('rejects string quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({
                quantity: '5'
            });

            assert.equal(response.status, 400);
            assert.equal(calls.increase.length, 0);
        });

        test('rejects missing quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({});

            assert.equal(response.status, 400);
            assert.equal(calls.increase.length, 0);
        });

        test('rejects invalid product UUID', async () => {
            const response = await authenticatedRequest(
                'patch',
                '/api/stock/invalid-id/increase'
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 400);
            assert.equal(calls.increase.length, 0);
        });

        test('returns 404 for a missing product', async () => {
            services.increase.execute = async () => {
                const error = new NotFoundError('Product not found.');
                throw error;
            };

            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${MISSING_PRODUCT_ID}/increase`
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 404);
        });

        test('returns 409 for stock overflow', async () => {
            services.increase.execute = async () => {
                const error = new ConflictError(
                    'Stock quantity exceeds the maximum safe integer.'
                );
                throw error;
            };

            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/increase`
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 409);
            assert.equal(
                response.body.message,
                'Stock quantity exceeds the maximum safe integer.'
            );
        });
    });

    describe('PATCH /api/stock/:productId/decrease', () => {
        test('decreases stock', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/decrease`
            ).send({
                quantity: 7
            });

            assert.equal(response.status, 200);

            assert.deepEqual(
                response.body,
                makeStock({ stockUnits: 13 })
            );

            assert.deepEqual(calls.decrease, [
                {
                    productId: PRODUCT_ID,
                    quantity: 7
                }
            ]);
        });

        test('allows stock to reach zero', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/decrease`
            ).send({
                quantity: 20
            });

            assert.equal(response.status, 200);
            assert.equal(response.body.stockUnits, 0);
        });

        test('rejects zero quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/decrease`
            ).send({
                quantity: 0
            });

            assert.equal(response.status, 400);
            assert.equal(calls.decrease.length, 0);
        });

        test('rejects negative quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/decrease`
            ).send({
                quantity: -1
            });

            assert.equal(response.status, 400);
            assert.equal(calls.decrease.length, 0);
        });

        test('rejects missing quantity', async () => {
            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/decrease`
            ).send({});

            assert.equal(response.status, 400);
            assert.equal(calls.decrease.length, 0);
        });

        test('rejects invalid product UUID', async () => {
            const response = await authenticatedRequest(
                'patch',
                '/api/stock/invalid-id/decrease'
            ).send({
                quantity: 3
            });

            assert.equal(response.status, 400);
            assert.equal(calls.decrease.length, 0);
        });

        test('returns 409 for insufficient stock', async () => {
            services.decrease.execute = async () => {
                const error = new ConflictError('Insufficient stock units.');
                throw error;
            };

            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${PRODUCT_ID}/decrease`
            ).send({
                quantity: 25
            });

            assert.equal(response.status, 409);
            assert.equal(
                response.body.message,
                'Insufficient stock units.'
            );
        });

        test('returns 404 for a missing product', async () => {
            services.decrease.execute = async () => {
                const error = new NotFoundError('Product not found.');
                throw error;
            };

            const response = await authenticatedRequest(
                'patch',
                `/api/stock/${MISSING_PRODUCT_ID}/decrease`
            ).send({
                quantity: 5
            });

            assert.equal(response.status, 404);
        });
    });

    describe('Authentication and authorization', () => {
        test('rejects requests without authentication', async () => {
            const response = await request(app)
                .get('/api/stock');

            assert.equal(response.status, 401);
            assert.equal(calls.search.length, 0);
        });

        test('rejects invalid JWT tokens', async () => {
            const response = await request(app)
                .get('/api/stock')
                .set('Cookie', 'laprizza_session=invalid-token');

            assert.equal(response.status, 401);
            assert.equal(calls.search.length, 0);
        });

        test('rejects Customer access', async () => {
            const response = await request(app)
                .get('/api/stock')
                .set(
                    'Cookie',
                    `laprizza_session=${customerToken()}`
                );

            assert.equal(response.status, 403);
            assert.equal(calls.search.length, 0);
        });

        test('rejects Customer stock increases', async () => {
            const response = await request(app)
                .patch(`/api/stock/${PRODUCT_ID}/increase`)
                .set(
                    'Cookie',
                    `laprizza_session=${customerToken()}`
                )
                .send({
                    quantity: 5
                });

            assert.equal(response.status, 403);
            assert.equal(calls.increase.length, 0);
        });

        test('rejects Customer stock decreases', async () => {
            const response = await request(app)
                .patch(`/api/stock/${PRODUCT_ID}/decrease`)
                .set(
                    'Cookie',
                    `laprizza_session=${customerToken()}`
                )
                .send({
                    quantity: 5
                });

            assert.equal(response.status, 403);
            assert.equal(calls.decrease.length, 0);
        });

        test('allows Manager access', async () => {
            const response = await authenticatedRequest(
                'get',
                '/api/stock'
            );

            assert.equal(response.status, 200);
            assert.equal(calls.search.length, 1);
        });
    });

    describe('Error handling', () => {
        test('returns 500 for unexpected service errors', async () => {
            services.search.execute = async () => {
                throw new Error('Unexpected database failure');
            };

            const originalConsoleError = console.error;
            console.error = () => {};

            try {
                const response = await authenticatedRequest(
                    'get',
                    '/api/stock'
                );

                assert.equal(response.status, 500);

                assert.equal(
                    response.body.message,
                    'Ocorreu um erro interno no servidor.'
                );

                assert.equal(
                    response.body.message.includes(
                        'Unexpected database failure'
                    ),
                    false
                );
            } finally {
                console.error = originalConsoleError;
            }
        });

        test('returns 400 for service validation errors', async () => {
            services.getById.execute = async () => {
                const error = new ValidationError(
                    'Product is not stock-controlled.'
                );
                throw error;
            };

            const response = await authenticatedRequest(
                'get',
                `/api/stock/${PRODUCT_ID}`
            );

            assert.equal(response.status, 400);
            assert.equal(
                response.body.message,
                'Product is not stock-controlled.'
            );
        });
    });
});
