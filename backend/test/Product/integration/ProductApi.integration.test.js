
'use strict';

const {
    describe,
    test,
    before,
    after,
    beforeEach
} = require('node:test');

const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const { randomUUID } = require('node:crypto');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { signSessionToken } = require('../../helpers/session');
const mongoose = require('mongoose');
const Allergen = require('../../../src/domain/allergen/Allergen');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require(
    '../../../src/infrastructure/database/models/UserModel'
);

const ProductModel = require(
    '../../../src/infrastructure/database/models/ProductModel'
);

const ProductCategoryModel = require(
    '../../../src/infrastructure/database/models/ProductCategoryModel'
);

const AllergenModel = require(
    '../../../src/infrastructure/database/models/AllergenModel'
);

const PizzaComponentTypeModel = require(
    '../../../src/infrastructure/database/models/PizzaComponentTypeModel'
);

const MongoProductRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductRepository'
);

const MongoProductCategoryRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductCategoryRepository'
);

const MongoAllergenRepository = require(
    '../../../src/infrastructure/database/repositories/MongoAllergenRepository'
);

const MongoPizzaComponentTypeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaComponentTypeRepository'
);

const CreateProductService = require(
    '../../../src/application/product/CreateProductService'
);

const GetProductByIdService = require(
    '../../../src/application/product/GetProductByIdService'
);

const SearchProductsService = require(
    '../../../src/application/product/SearchProductsService'
);

const UpdateProductService = require(
    '../../../src/application/product/UpdateProductService'
);

const DeactivateProductService = require(
    '../../../src/application/product/DeactivateProductService'
);

const ProductReferenceValidator = require(
    '../../../src/application/product/ProductReferenceValidator'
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

describe('BCK05 - Product API Integration', () => {
    const baseUrl = '/api/products';

    let mongoServer;
    let app;
    let managerToken;
    let customerToken;
    let originalJwtSecret;
    let categoryCode;

    function validProduct(overrides = {}) {
        return {
            name: 'Margherita',
            description: 'Classic pizza',
            categoryCode,
            allergenCodes: [],
            isSellable: true,
            sellingInformation: {
                price: 9.5
            },
            stockInformation: null,
            pizzaComponentTypeCode: null,
            ...overrides
        };
    }

    function managerRequest(method, path) {
        return request(app)[method](path)
            .set('Cookie', `laprizza_session=${managerToken}`);
    }

    async function createProduct(data = validProduct()) {
        const response = await managerRequest('post', baseUrl)
            .send(data);

        assert.strictEqual(
            response.status,
            201,
            JSON.stringify(response.body)
        );

        assert.ok(response.body.id);

        return response.body;
    }

    async function createCategory() {
        const category = await ProductCategoryModel.create({
            _id: 'PIZZAS',
            name: 'Pizzas',
            description: 'Pizza products'
        });

        return category._id.toString();
    }

    async function createAllergen(name = 'Glúten') {
        const allergen = await AllergenModel.create({
            _id: Allergen.create({ name }).code,
            name
        });

        return allergen._id.toString();
    }

    async function getPersistedProduct(id) {
        const product = await ProductModel.findById(id);

        assert.ok(product, `Product ${id} should exist`);

        return product;
    }

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;

        process.env.JWT_SECRET =
            'bck05-api-integration-test-secret';

        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        await Promise.all([
            UserModel.init(),
            ProductModel.init(),
            ProductCategoryModel.init(),
            AllergenModel.init(),
            PizzaComponentTypeModel.init()
        ]);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'manager-bck05-integration@example.com',
            passwordHash: 'test-hash',
            roles: ['Manager'],
            active: true,
            activatedAt: new Date()
        });

        const customer = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'customer-bck05-integration@example.com',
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

        const productRepository =
            new MongoProductRepository();

        const productCategoryRepository =
            new MongoProductCategoryRepository();

        const allergenRepository =
            new MongoAllergenRepository();

        const pizzaComponentTypeRepository =
            new MongoPizzaComponentTypeRepository();

        const referenceValidator =
            new ProductReferenceValidator({
                productCategoryRepository,
                allergenRepository,
                pizzaComponentTypeRepository,
                productRepository
            });

        const services = {
            create: new CreateProductService(
                productRepository,
                referenceValidator
            ),

            getById: new GetProductByIdService(
                productRepository
            ),

            search: new SearchProductsService(
                productRepository
            ),

            update: new UpdateProductService(
                productRepository,
                referenceValidator
            ),

            deactivate: new DeactivateProductService(
                productRepository
            )
        };

        const controller = new ProductController({ createProductService: services.create, updateProductService: services.update, getProductByIdService: services.getById, searchProductsService: services.search, activateProductService: services.activate, deactivateProductService: services.deactivate });

        app = express();
        app.use(express.json());

        app.use(
            baseUrl,
            createProductRouter(controller, createSecurity().routeGuards)
        );

        app.use(errorHandler);
    }, { timeout: 120000 });

    beforeEach(async () => {
        await ProductModel.deleteMany({});
        await ProductCategoryModel.deleteMany({});
        await AllergenModel.deleteMany({});
        await PizzaComponentTypeModel.deleteMany({});

        categoryCode = await createCategory();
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
        test('creates and persists a product', async () => {
            const created = await createProduct();

            assert.strictEqual(created.name, 'Margherita');
            assert.strictEqual(created.categoryCode, categoryCode);
            assert.strictEqual(created.isSellable, true);

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(
                persisted.name,
                'Margherita'
            );

            assert.strictEqual(
                persisted.sellingInformation.price,
                9.5
            );
        });

        test('creates a product with valid allergens', async () => {
            const allergenCode = await createAllergen();

            const created = await createProduct(
                validProduct({
                    allergenCodes: [allergenCode]
                })
            );

            assert.deepStrictEqual(
                created.allergenCodes,
                [allergenCode]
            );

            const persisted =
                await getPersistedProduct(created.id);

            assert.deepStrictEqual(
                Array.from(persisted.allergenCodes),
                [allergenCode]
            );
        });

        test('creates a product with multiple allergens', async () => {
            const glutenId = await createAllergen('Glúten');
            const milkId = await createAllergen('Leite');

            const allergenCodes = [glutenId, milkId];

            const created = await createProduct(
                validProduct({ allergenCodes })
            );

            assert.deepStrictEqual(
                [...created.allergenCodes].sort(),
                [...allergenCodes].sort()
            );

            const persisted =
                await getPersistedProduct(created.id);

            assert.deepStrictEqual(
                [...persisted.allergenCodes].sort(),
                [...allergenCodes].sort()
            );
        });

        test('rejects a nonexistent category without persisting', async () => {
            const response = await managerRequest('post', baseUrl)
                .send(validProduct({
                    categoryCode: 'nonexistent-category'
                }));

            assert.strictEqual(
                response.status,
                400,
                JSON.stringify(response.body)
            );

            assert.strictEqual(
                await ProductModel.countDocuments(),
                0
            );
        });

        test('rejects a nonexistent allergen without persisting', async () => {
            const response = await managerRequest('post', baseUrl)
                .send(validProduct({
                    allergenCodes: ['nonexistent-allergen']
                }));

            assert.strictEqual(response.status, 400);

            assert.strictEqual(
                await ProductModel.countDocuments(),
                0
            );
        });

        test('rejects a nonexistent pizza component type', async () => {
            const response = await managerRequest('post', baseUrl)
                .send(validProduct({
                    pizzaComponentTypeCode: 'nonexistent-type'
                }));

            assert.strictEqual(response.status, 400);

            assert.strictEqual(
                await ProductModel.countDocuments(),
                0
            );
        });

        test('rejects invalid request data before persistence', async () => {
            const response = await managerRequest('post', baseUrl)
                .send({
                    name: 'Incomplete Product'
                });

            assert.strictEqual(response.status, 400);

            assert.strictEqual(
                await ProductModel.countDocuments(),
                0
            );
        });
    });

    describe('GET - Search', () => {
        test('returns products persisted in MongoDB', async () => {
            await createProduct();

            await createProduct(validProduct({
                name: 'Pepperoni'
            }));

            const response = await managerRequest('get', baseUrl);

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.length, 2);

            const names = response.body.map(
                product => product.name
            );

            assert.ok(names.includes('Margherita'));
            assert.ok(names.includes('Pepperoni'));
        });

        test('filters persisted products by name', async () => {
            await createProduct();

            await createProduct(validProduct({
                name: 'Pepperoni'
            }));

            const response = await managerRequest('get', baseUrl)
                .query({ name: 'marg' });

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.length, 1);
            assert.strictEqual(
                response.body[0].name,
                'Margherita'
            );
        });

        test('filters products by category', async () => {
            await createProduct();

            const response = await managerRequest('get', baseUrl)
                .query({ categoryCode });

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.length, 1);
            assert.strictEqual(
                response.body[0].categoryCode,
                categoryCode
            );
        });

        test('filters products by allergen', async () => {
            const glutenId = await createAllergen('Glúten');
            const milkId = await createAllergen('Leite');

            const glutenProduct = await createProduct(
                validProduct({
                    name: 'Gluten Pizza',
                    allergenCodes: [glutenId]
                })
            );

            await createProduct(validProduct({
                name: 'Milk Pizza',
                allergenCodes: [milkId]
            }));

            const response = await managerRequest('get', baseUrl)
                .query({ allergenCode: glutenId });

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.strictEqual(response.body.length, 1);
            assert.strictEqual(
                response.body[0].id,
                glutenProduct.id
            );
        });

        test('filters active products', async () => {
            const activeProduct = await createProduct(
                validProduct({ name: 'Active Pizza' })
            );

            const inactiveProduct = await createProduct(
                validProduct({ name: 'Inactive Pizza' })
            );

            await managerRequest(
                'patch',
                `${baseUrl}/${inactiveProduct.id}/deactivate`
            );

            const response = await managerRequest('get', baseUrl)
                .query({ active: 'true' });

            assert.strictEqual(response.status, 200);

            assert.ok(
                response.body.some(
                    product => product.id === activeProduct.id
                )
            );

            assert.ok(
                response.body.every(
                    product => product.active === true
                )
            );
        });

        test('keeps deactivated products searchable', async () => {
            const created = await createProduct();

            const deactivationResponse = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}/deactivate`
            );

            assert.strictEqual(
                deactivationResponse.status,
                200
            );

            const response = await managerRequest('get', baseUrl)
                .query({ active: 'false' });

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.ok(
                response.body.some(
                    product =>
                        product.id === created.id &&
                        product.active === false
                )
            );
        });

        test('supports pagination over persisted products', async () => {
            const createdIds = [];

            for (const name of [
                'Alpha Pizza',
                'Beta Pizza',
                'Gamma Pizza'
            ]) {
                const created = await createProduct(
                    validProduct({ name })
                );

                createdIds.push(created.id);
            }

            const response = await managerRequest('get', baseUrl)
                .query({
                    limit: '1',
                    skip: '1'
                });

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.length, 1);

            assert.ok(
                createdIds.includes(response.body[0].id)
            );

            const firstPage = await managerRequest('get', baseUrl)
                .query({ limit: '1', skip: '0' });

            assert.strictEqual(firstPage.status, 200);
            assert.strictEqual(firstPage.body.length, 1);

            assert.notStrictEqual(
                response.body[0].id,
                firstPage.body[0].id
            );
        });

        test('returns an empty array when nothing matches', async () => {
            await createProduct();

            const response = await managerRequest('get', baseUrl)
                .query({ name: 'NoSuchProductXYZ' });

            assert.strictEqual(response.status, 200);
            assert.deepStrictEqual(response.body, []);
        });

        test('rejects invalid search filters', async () => {
            const response = await managerRequest('get', baseUrl)
                .query({ limit: '0' });

            assert.strictEqual(response.status, 400);
        });
    });

    describe('GET - By ID', () => {
        test('retrieves a previously persisted product', async () => {
            const created = await createProduct();

            const response = await managerRequest(
                'get',
                `${baseUrl}/${created.id}`
            );

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.id, created.id);
            assert.strictEqual(
                response.body.name,
                'Margherita'
            );
        });

        test('returns 404 for a nonexistent product', async () => {
            const response = await managerRequest(
                'get',
                `${baseUrl}/${randomUUID()}`
            );

            assert.strictEqual(response.status, 404);
        });

        test('rejects an invalid product identifier', async () => {
            const response = await managerRequest(
                'get',
                `${baseUrl}/invalid-id`
            );

            assert.strictEqual(response.status, 400);
        });
    });

    describe('PATCH - Update', () => {
        test('updates and persists product changes', async () => {
            const created = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}`
            ).send({
                name: 'Margherita Special',
                sellingInformation: {
                    price: 12.5
                }
            });

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.strictEqual(
                response.body.name,
                'Margherita Special'
            );

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(
                persisted.name,
                'Margherita Special'
            );

            assert.strictEqual(
                persisted.sellingInformation.price,
                12.5
            );
        });

        test('preserves other fields during a partial update', async () => {
            const allergenCode = await createAllergen();

            const created = await createProduct(
                validProduct({
                    allergenCodes: [allergenCode]
                })
            );

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}`
            ).send({
                name: 'Renamed Margherita'
            });

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.strictEqual(
                response.body.name,
                'Renamed Margherita'
            );

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(
                persisted.name,
                'Renamed Margherita'
            );

            assert.strictEqual(
                persisted.categoryCode,
                categoryCode
            );

            assert.deepStrictEqual(
                Array.from(persisted.allergenCodes),
                [allergenCode]
            );

            assert.strictEqual(
                persisted.sellingInformation.price,
                9.5
            );

            assert.strictEqual(
                persisted.description,
                'Classic pizza'
            );
        });

        test('updates a product with valid allergens', async () => {
            const allergenCode = await createAllergen();
            const created = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}`
            ).send({
                allergenCodes: [allergenCode]
            });

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            const persisted =
                await getPersistedProduct(created.id);

            assert.deepStrictEqual(
                Array.from(persisted.allergenCodes),
                [allergenCode]
            );
        });

        test('rejects invalid updates without changing MongoDB', async () => {
            const created = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}`
            ).send({
                sellingInformation: {
                    price: -5
                }
            });

            assert.strictEqual(response.status, 400);

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(
                persisted.sellingInformation.price,
                9.5
            );
        });

        test('rejects updates with nonexistent references', async () => {
            const created = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}`
            ).send({
                categoryCode: 'nonexistent-category'
            });

            assert.strictEqual(response.status, 400);

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(
                persisted.categoryCode,
                categoryCode
            );
        });

        test('returns 404 when updating a nonexistent product', async () => {
            const response = await managerRequest(
                'patch',
                `${baseUrl}/${randomUUID()}`
            ).send({
                name: 'Updated Product'
            });

            assert.strictEqual(response.status, 404);
        });
    });

    describe('PATCH - Deactivate', () => {
        test('deactivates a product without deleting it', async () => {
            const created = await createProduct();

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}/deactivate`
            );

            assert.strictEqual(
                response.status,
                200,
                JSON.stringify(response.body)
            );

            assert.strictEqual(response.body.active, false);

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(persisted.active, false);
        });

        test('deactivation is idempotent', async () => {
            const created = await createProduct();

            const path =
                `${baseUrl}/${created.id}/deactivate`;

            const firstResponse =
                await managerRequest('patch', path);

            const secondResponse =
                await managerRequest('patch', path);

            assert.strictEqual(firstResponse.status, 200);
            assert.strictEqual(secondResponse.status, 200);
            assert.strictEqual(
                secondResponse.body.active,
                false
            );

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(persisted.active, false);
        });

        test('returns 404 for a nonexistent product', async () => {
            const response = await managerRequest(
                'patch',
                `${baseUrl}/${randomUUID()}/deactivate`
            );

            assert.strictEqual(response.status, 404);
        });

        test('preserves product information after deactivation', async () => {
            const allergenCode = await createAllergen();

            const created = await createProduct(
                validProduct({
                    allergenCodes: [allergenCode]
                })
            );

            const response = await managerRequest(
                'patch',
                `${baseUrl}/${created.id}/deactivate`
            );

            assert.strictEqual(response.status, 200);

            const persisted =
                await getPersistedProduct(created.id);

            assert.strictEqual(persisted.active, false);
            assert.strictEqual(
                persisted.name,
                'Margherita'
            );
            assert.strictEqual(
                persisted.categoryCode,
                categoryCode
            );
            assert.deepStrictEqual(
                Array.from(persisted.allergenCodes),
                [allergenCode]
            );
            assert.strictEqual(
                persisted.sellingInformation.price,
                9.5
            );
        });
    });

    describe('Production mode, recipe and stock units per sale', () => {
        // Only pizza components have recipes, and their ingredients are
        // pizza components too (only pizzas have a BOM).
        async function componentProduct(overrides = {}) {
            const type = await PizzaComponentTypeModel.findOne({ name: 'Base Dough' }) ??
                await PizzaComponentTypeModel.create({
                    _id: 'BASE_DOUGH',
                    name: 'Base Dough',
                    assemblyOrder: 1,
                    minComponents: 0,
                    maxComponents: null
                });

            return validProduct({
                isSellable: false,
                sellingInformation: null,
                pizzaComponentTypeCode: String(type._id),
                ...overrides
            });
        }

        test('persists an internally produced product with its recipe', async () => {
            const flour = await createProduct(await componentProduct({
                name: 'Flour',
                productionMode: 'PURCHASED'
            }));

            const dough = await createProduct(await componentProduct({
                name: 'Dough',
                productionMode: 'INTERNAL',
                recipe: { items: [{ productId: flour.id, quantity: 100 }] }
            }));

            const response = await managerRequest('get', `${baseUrl}/${dough.id}`);

            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.body.productionMode, 'INTERNAL');
            assert.deepStrictEqual(response.body.recipe, {
                items: [{ productId: flour.id, quantity: 100 }]
            });
        });

        test('persists the stock units consumed per sale', async () => {
            const water = await createProduct(validProduct({
                name: 'Water',
                sellingInformation: { price: 1, stockUnitsConsumed: 1 },
                stockInformation: { stockUnits: 24 }
            }));

            const stored = await ProductModel.findById(water.id).lean();

            assert.strictEqual(stored.sellingInformation.stockUnitsConsumed, 1);
        });

        test('rejects a recipe with an unknown ingredient', async () => {
            const response = await managerRequest('post', baseUrl).send(validProduct({
                name: 'Dough',
                productionMode: 'INTERNAL',
                recipe: { items: [{ productId: randomUUID(), quantity: 1 }] }
            }));

            assert.strictEqual(response.status, 400);
            assert.strictEqual(await ProductModel.countDocuments(), 0);
        });

        test('rejects an update that creates a cycle between recipes', async () => {
            const sauce = await createProduct(await componentProduct({
                name: 'Sauce',
                productionMode: 'INTERNAL'
            }));

            const dough = await createProduct(await componentProduct({
                name: 'Dough',
                productionMode: 'INTERNAL',
                recipe: { items: [{ productId: sauce.id, quantity: 1 }] }
            }));

            const response = await managerRequest('patch', `${baseUrl}/${sauce.id}`)
                .send({ recipe: { items: [{ productId: dough.id, quantity: 1 }] } });

            assert.strictEqual(response.status, 400);

            const stored = await ProductModel.findById(sauce.id).lean();

            assert.strictEqual(stored.recipe, null);
        });

        test('rejects a recipe for a product that is not a pizza component', async () => {
            const flour = await createProduct(await componentProduct({
                name: 'Flour',
                productionMode: 'PURCHASED'
            }));

            const response = await managerRequest('post', baseUrl).send(validProduct({
                name: 'Garlic Bread',
                productionMode: 'INTERNAL',
                recipe: { items: [{ productId: flour.id, quantity: 1 }] }
            }));

            assert.strictEqual(response.status, 400);
            assert.strictEqual(await ProductModel.countDocuments(), 1);
        });

        test('rejects a recipe ingredient that is not a pizza component', async () => {
            const cola = await createProduct(validProduct({ name: 'Cola' }));

            const response = await managerRequest('post', baseUrl).send(await componentProduct({
                name: 'Dough',
                productionMode: 'INTERNAL',
                recipe: { items: [{ productId: cola.id, quantity: 1 }] }
            }));

            assert.strictEqual(response.status, 400);
            assert.strictEqual(await ProductModel.countDocuments(), 1);
        });

        test('rejects a recipe for a purchased product', async () => {
            const response = await managerRequest('post', baseUrl).send(validProduct({
                productionMode: 'PURCHASED',
                recipe: { items: [{ productId: randomUUID(), quantity: 1 }] }
            }));

            assert.strictEqual(response.status, 400);
        });
    });

    describe('Authentication and Authorization', () => {
        test('rejects requests without authentication', async () => {
            const response = await request(app)
                .get(baseUrl);

            assert.strictEqual(response.status, 401);
        });

        test('rejects invalid authentication tokens', async () => {
            const response = await request(app)
                .get(baseUrl)
                .set(
                    'Cookie',
                    'laprizza_session=invalid-token'
                );

            assert.strictEqual(response.status, 401);
        });

        test('rejects non-Manager users', async () => {
            const response = await request(app)
                .post(baseUrl)
                .set(
                    'Cookie',
                    `laprizza_session=${customerToken}`
                )
                .send(validProduct());

            assert.strictEqual(response.status, 403);

            assert.strictEqual(
                await ProductModel.countDocuments(),
                0
            );
        });
    });
});
