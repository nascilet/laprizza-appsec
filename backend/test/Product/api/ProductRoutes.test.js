const {
    describe,
    test,
    before,
    beforeEach,
    after
} = require('node:test');

const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const ConflictError = require('../../../src/application/errors/ConflictError');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const ValidationError = require('../../../src/application/errors/ValidationError.js');
const NotFoundError = require('../../../src/application/errors/NotFoundError.js');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { signSessionToken } = require('../../helpers/session');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require(
    '../../../src/infrastructure/database/models/UserModel'
);

const ProductController = require(
    '../../../src/presentation/controllers/ProductController'
);

const createProductRouter = require(
    '../../../src/presentation/routes/product.routes'
);

const errorHandler = require(
    '../../../src/presentation/middleware/error.middleware'
);

const PRODUCT_ID = '123e4567-e89b-42d3-a456-426614174001';
const MISSING_PRODUCT_ID = '123e4567-e89b-42d3-a456-426614174099';

function makeProduct(overrides = {}) {
    const data = {
        id: PRODUCT_ID,
        name: 'Mozzarella',
        description: 'Queijo mozzarella',
        categoryCode: 'category-1',
        allergenCodes: ['allergen-1'],
        isSellable: false,
        sellingInformation: null,
        stockInformation: {
            stockUnits: 20
        },
        pizzaComponentTypeCode: 'cheese-type',
        active: true,
        ...overrides
    };

    return {
        ...data,

        toJSON() {
            const { toJSON, ...json } = this;
            return json;
        }
    };
}

function makeServices() {
    const calls = {
        create: [],
        update: [],
        getById: [],
        search: [],
        deactivate: []
    };

    const services = {
        create: {
            async execute(data) {
                calls.create.push(data);
                return makeProduct(data);
            }
        },

        update: {
            async execute(id, changes) {
                calls.update.push({ id, changes });

                return makeProduct({
                    id,
                    ...changes
                });
            }
        },

        getById: {
            async execute(id) {
                calls.getById.push(id);
                return makeProduct({ id });
            }
        },

        search: {
            async execute(filters) {
                calls.search.push(filters);
                return [makeProduct()];
            }
        },

        deactivate: {
            async execute(id) {
                calls.deactivate.push(id);

                return makeProduct({
                    id,
                    active: false
                });
            }
        }
    };

    return { services, calls };
}

function createApp(services) {
    const app = express();

    app.use(express.json());

    const controller = new ProductController({ createProductService: services.create, updateProductService: services.update, getProductByIdService: services.getById, searchProductsService: services.search, activateProductService: services.activate, deactivateProductService: services.deactivate });

    app.use(
        '/api/products',
        createProductRouter(controller, createSecurity().routeGuards)
    );

    app.use(errorHandler);

    return app;
}

describe('US05 - Product API', () => {
    let app;
    let services;
    let calls;

    let mongoServer;
    let previousJwtSecret;

    let managerId;
    let customerId;

    function managerToken() {
        return signSessionToken(
            {
                sub: managerId.toString()
            },
            process.env.JWT_SECRET
        );
    }

    function customerToken() {
        return signSessionToken(
            {
                sub: customerId.toString()
            },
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
        process.env.JWT_SECRET = 'us05-test-secret';

        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        managerId = require('node:crypto').randomUUID();
        customerId = require('node:crypto').randomUUID();

        // Inserção direta para não depender de outros
        // campos obrigatórios do UserModel.
        await UserModel.collection.insertMany([
            {
                _id: managerId,
                email: 'manager-us05@test.local',
                roles: ['Manager'],
                active: true
            },
            {
                _id: customerId,
                email: 'customer-us05@test.local',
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

    test('rejects requests without authentication', async () => {
        const response = await request(app)
            .get('/api/products');

        assert.equal(response.status, 401);
        assert.equal(
            response.body.message,
            'Sessão inválida ou expirada.'
        );

        assert.equal(calls.search.length, 0);
    });

    test('rejects access from a non-Manager user', async () => {
        const response = await request(app)
            .get('/api/products')
            .set(
                'Cookie',
                `laprizza_session=${customerToken()}`
            );

        assert.equal(response.status, 403);
        assert.equal(
            response.body.message,
            'Não tens permissões para executar esta operação.'
        );

        assert.equal(calls.search.length, 0);
    });

    test('creates a product', async () => {
        const data = {
            name: 'Mozzarella',
            description: 'Queijo mozzarella',
            categoryCode: 'category-1',
            allergenCodes: ['allergen-1'],
            isSellable: false,
            pizzaComponentTypeCode: 'cheese-type'
        };

        const response = await authenticatedRequest(
            'post',
            '/api/products'
        ).send(data);

        assert.equal(response.status, 201);
        assert.equal(response.body.id, PRODUCT_ID);
        assert.equal(response.body.name, 'Mozzarella');

        assert.deepEqual(calls.create[0], data);
    });

    test('searches products', async () => {
        const response = await authenticatedRequest(
            'get',
            '/api/products'
        ).query({
            name: 'Mozzarella'
        });

        assert.equal(response.status, 200);
        assert.equal(response.body.length, 1);
        assert.equal(response.body[0].id, PRODUCT_ID);
        assert.equal(response.body[0].name, 'Mozzarella');

        assert.equal(
            calls.search[0].name,
            'Mozzarella'
        );
    });

    test('gets a product by UUID v4', async () => {
        const response = await authenticatedRequest(
            'get',
            `/api/products/${PRODUCT_ID}`
        );

        assert.equal(response.status, 200);
        assert.equal(response.body.id, PRODUCT_ID);
        assert.equal(calls.getById[0], PRODUCT_ID);
    });

    test('updates a product by UUID v4', async () => {
        const changes = {
            name: 'Mozzarella Premium'
        };

        const response = await authenticatedRequest(
            'patch',
            `/api/products/${PRODUCT_ID}`
        ).send(changes);

        assert.equal(response.status, 200);
        assert.equal(
            response.body.name,
            'Mozzarella Premium'
        );

        assert.deepEqual(calls.update[0], {
            id: PRODUCT_ID,
            changes
        });
    });

    test('deactivates a product by UUID v4', async () => {
        const response = await authenticatedRequest(
            'patch',
            `/api/products/${PRODUCT_ID}/deactivate`
        );

        assert.equal(response.status, 200);
        assert.equal(response.body.active, false);
        assert.equal(response.body.id, PRODUCT_ID);

        assert.equal(calls.deactivate[0], PRODUCT_ID);
    });

    test('returns 404 when a product is not found', async () => {
        services.getById.execute = async () => {
            const error = new NotFoundError('Product not found.');
            throw error;
        };

        const response = await authenticatedRequest(
            'get',
            `/api/products/${MISSING_PRODUCT_ID}`
        );

        assert.equal(response.status, 404);
        assert.equal(
            response.body.message,
            'Product not found.'
        );
    });

    test('returns 400 for invalid product data', async () => {
        services.create.execute = async () => {
            const error = new ValidationError('Invalid product data.');
            throw error;
        };

        const response = await authenticatedRequest(
            'post',
            '/api/products'
        ).send({
            name: 'Mozzarella',
            description: 'Queijo mozzarella',
            categoryCode: 'category-1',
            allergenCodes: [],
            isSellable: false
        });

        assert.equal(response.status, 400);
        assert.equal(
            response.body.message,
            'Invalid product data.'
        );
    });

    test('returns 409 for duplicate product identifiers', async () => {
        services.create.execute = async () => {
            throw new ConflictError('Já existe um produto com este identificador.');
        };

        const response = await authenticatedRequest(
            'post',
            '/api/products'
        ).send({
            name: 'Mozzarella',
            description: 'Queijo mozzarella',
            categoryCode: 'category-1',
            allergenCodes: [],
            isSellable: false
        });

        assert.equal(response.status, 409);
        assert.equal(
            response.body.message,
            'Já existe um produto com este identificador.'
        );
    });

    // Persistence errors are translated by the repositories; one that reaches
    // the presentation layer is an internal defect and is not exposed.
    test('does not expose persistence validation errors', async () => {
        services.create.execute = async () => {
            const error = new Error('Invalid document');
            error.name = 'ValidationError';
            throw error;
        };

        const response = await authenticatedRequest(
            'post',
            '/api/products'
        ).send({
            name: 'Mozzarella',
            description: 'Queijo mozzarella',
            categoryCode: 'category-1',
            allergenCodes: [],
            isSellable: false
        });

        assert.equal(response.status, 500);
        assert.equal(
            response.body.message,
            'Ocorreu um erro interno no servidor.'
        );
    });

    test('returns 400 for domain validation errors', async () => {
        services.create.execute = async () => {
            throw new DomainValidationError(
                'Product name is required.'
            );
        };

        const response = await authenticatedRequest(
            'post',
            '/api/products'
        ).send({
            name: 'Mozzarella',
            description: 'Queijo mozzarella',
            categoryCode: 'category-1',
            allergenCodes: [],
            isSellable: false
        });

        assert.equal(response.status, 400);
        assert.equal(
            response.body.message,
            'Product name is required.'
        );
    });

    test('returns 500 for unexpected errors', async () => {
        services.search.execute = async () => {
            throw new Error('Unexpected database failure');
        };

        const originalConsoleError = console.error;
        console.error = () => { };

        try {
            const response = await authenticatedRequest(
                'get',
                '/api/products'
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

    test('does not allow a Customer to create a product', async () => {
        const response = await request(app)
            .post('/api/products')
            .set(
                'Cookie',
                `laprizza_session=${customerToken()}`
            )
            .send({
                name: 'Mozzarella',
                description: 'Queijo mozzarella',
                categoryCode: 'category-1',
                allergenCodes: [],
                isSellable: false
            });

        assert.equal(response.status, 403);
        assert.equal(calls.create.length, 0);
    });

    test('does not allow unauthenticated product updates', async () => {
        const response = await request(app)
            .patch(`/api/products/${PRODUCT_ID}`)
            .send({
                name: 'Mozzarella Premium'
            });

        assert.equal(response.status, 401);
        assert.equal(calls.update.length, 0);
    });

    test('does not allow a Customer to deactivate products', async () => {
        const response = await request(app)
            .patch(
                `/api/products/${PRODUCT_ID}/deactivate`
            )
            .set(
                'Cookie',
                `laprizza_session=${customerToken()}`
            );

        assert.equal(response.status, 403);
        assert.equal(calls.deactivate.length, 0);
    });
});
