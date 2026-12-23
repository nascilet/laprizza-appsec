
const {
    describe,
    test,
    before,
    beforeEach,
    after
} = require('node:test');

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Product = require('../../../src/domain/product/Product');

const MongoProductRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductRepository'
);

const ProductModel = require(
    '../../../src/infrastructure/database/models/ProductModel'
);

const ConflictError = require(
    '../../../src/application/errors/ConflictError'
);

const PRODUCT_ID_1 = '123e4567-e89b-42d3-a456-426614174001';
const PRODUCT_ID_2 = '123e4567-e89b-42d3-a456-426614174002';
const PRODUCT_ID_3 = '123e4567-e89b-42d3-a456-426614174003';
const PIZZA_ID = '123e4567-e89b-42d3-a456-426614174004';
const MISSING_ID = '123e4567-e89b-42d3-a456-426614174099';

describe('US05 - MongoProductRepository Integration', () => {
    let mongoServer;
    let repository;

    const validData = {
        id: PRODUCT_ID_1,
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
        defaultPizzaConfiguration: null
    };

    const makeProduct = (overrides = {}) =>
        new Product({
            ...validData,
            ...overrides
        });

    before(async () => {
        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        await ProductModel.init();

        repository = new MongoProductRepository();
    }, { timeout: 120000 });

    beforeEach(async () => {
        await ProductModel.deleteMany({});
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    }, { timeout: 30000 });

    test('creates and persists a product', async () => {
        const product = makeProduct();

        const created = await repository.create(product);

        assert.equal(created.id, PRODUCT_ID_1);
        assert.equal(created.name, 'Mozzarella');

        const document = await ProductModel.findById(PRODUCT_ID_1);

        assert.notEqual(document, null);
        assert.equal(document.name, 'Mozzarella');
    });

    test('finds an existing product by ID', async () => {
        await repository.create(makeProduct());

        const found = await repository.findById(PRODUCT_ID_1);

        assert.notEqual(found, null);
        assert.equal(found.id, PRODUCT_ID_1);
        assert.equal(found.categoryCode, 'category-1');
    });

    test('returns null when a product does not exist', async () => {
        const result = await repository.findById(MISSING_ID);

        assert.equal(result, null);
    });

    test('updates an existing product', async () => {
        await repository.create(makeProduct());

        const product = await repository.findById(PRODUCT_ID_1);

        product.update({
            name: 'Mozzarella Premium',
            description: 'Nova descrição'
        });

        const updated = await repository.update(product);

        assert.equal(updated.name, 'Mozzarella Premium');

        const document = await ProductModel.findById(PRODUCT_ID_1);

        assert.equal(document.name, 'Mozzarella Premium');
        assert.equal(document.description, 'Nova descrição');
    });

    test(
        'rejects a stale product update and prevents lost updates',
        async () => {
            await repository.create(makeProduct());

            const managerA = await repository.findById(PRODUCT_ID_1);
            const managerB = await repository.findById(PRODUCT_ID_1);

            assert.equal(managerA.version, managerB.version);

            const initialVersion = managerA.version;

            assert.equal(
                Number.isSafeInteger(initialVersion),
                true
            );

            managerA.update({
                name: 'Mozzarella Premium'
            });

            const resultA = await repository.update(
                managerA,
                {
                    expectedVersion: initialVersion
                }
            );

            assert.equal(resultA.name, 'Mozzarella Premium');
            assert.equal(resultA.version, initialVersion + 1);

            managerB.update({
                description: 'Descrição do Manager B'
            });

            await assert.rejects(
                () => repository.update(
                    managerB,
                    {
                        expectedVersion: initialVersion
                    }
                ),
                error =>
                    error instanceof ConflictError &&
                    /modified by another operation/.test(
                        error.message
                    )
            );

            const stored = await repository.findById(PRODUCT_ID_1);

            assert.equal(stored.name, 'Mozzarella Premium');
            assert.equal(stored.description, 'Queijo mozzarella');
            assert.equal(stored.version, initialVersion + 1);
        }
    );

    test(
        'allows only one of two concurrent updates to the same product',
        async () => {
            await repository.create(makeProduct());

            const managerA = await repository.findById(PRODUCT_ID_1);
            const managerB = await repository.findById(PRODUCT_ID_1);

            const initialVersion = managerA.version;

            assert.equal(
                Number.isSafeInteger(initialVersion),
                true
            );

            assert.equal(managerB.version, initialVersion);

            managerA.update({
                name: 'Updated by Manager A'
            });

            managerB.update({
                name: 'Updated by Manager B'
            });

            const results = await Promise.allSettled([
                repository.update(
                    managerA,
                    {
                        expectedVersion: initialVersion
                    }
                ),
                repository.update(
                    managerB,
                    {
                        expectedVersion: initialVersion
                    }
                )
            ]);

            const successful = results.filter(
                result => result.status === 'fulfilled'
            );

            const rejected = results.filter(
                result => result.status === 'rejected'
            );

            assert.equal(successful.length, 1);
            assert.equal(rejected.length, 1);

            assert.equal(
                rejected[0].reason instanceof ConflictError,
                true
            );

            assert.match(
                rejected[0].reason.message,
                /modified by another operation/
            );

            const winningName = successful[0].value.name;

            assert.ok(
                [
                    'Updated by Manager A',
                    'Updated by Manager B'
                ].includes(winningName)
            );

            const stored = await repository.findById(PRODUCT_ID_1);

            assert.equal(stored.name, winningName);

            assert.equal(stored.version, initialVersion + 1);

            const document = await ProductModel.findById(
                PRODUCT_ID_1
            );

            assert.equal(document.name, winningName);
            assert.equal(document.__v, initialVersion + 1);
        }
    );

    test('returns null when updating a missing product', async () => {
        const result = await repository.update(
            makeProduct({
                id: MISSING_ID
            })
        );

        assert.equal(result, null);
    });

    test('persists product deactivation', async () => {
        await repository.create(makeProduct());

        const product = await repository.findById(PRODUCT_ID_1);

        product.deactivate();

        await repository.update(product);

        const found = await repository.findById(PRODUCT_ID_1);

        assert.equal(found.active, false);
        assert.equal(found.name, 'Mozzarella');
    });

    test('persists allergens and pizza component type', async () => {
        await repository.create(
            makeProduct({
                allergenCodes: ['milk', 'soy'],
                pizzaComponentTypeCode: 'cheese-type'
            })
        );

        const found = await repository.findById(PRODUCT_ID_1);

        assert.deepEqual(found.allergenCodes, ['milk', 'soy']);
        assert.equal(found.pizzaComponentTypeCode, 'cheese-type');
    });

    test('persists selling information', async () => {
        await repository.create(
            makeProduct({
                isSellable: true,
                sellingInformation: {
                    price: 8.5
                }
            })
        );

        const found = await repository.findById(PRODUCT_ID_1);

        assert.equal(found.isSellable, true);
        assert.equal(found.sellingInformation.price, 8.5);
    });

    test('persists stock information', async () => {
        await repository.create(
            makeProduct({
                stockInformation: {
                    stockUnits: 30
                }
            })
        );

        const found = await repository.findById(PRODUCT_ID_1);

        assert.equal(found.stockInformation.stockUnits.value, 30);
    });

    test('preserves default pizza configuration', async () => {
        const configuration = {
            components: [PRODUCT_ID_2, PRODUCT_ID_3]
        };

        await repository.create(
            makeProduct({
                id: PIZZA_ID,
                name: 'Pizza Especial',
                isSellable: true,
                sellingInformation: null,
                pizzaComponentTypeCode: null,
                stockInformation: null,
                defaultPizzaConfiguration: configuration
            })
        );

        const found = await repository.findById(PIZZA_ID);

        assert.deepEqual(
            found.defaultPizzaConfiguration,
            configuration
        );
    });

    test('searches products by name', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                name: 'Mozzarella'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                name: 'Tomate'
            })
        );

        const results = await repository.search({
            name: 'mozza'
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].name, 'Mozzarella');
    });

    test('searches products by category', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                categoryCode: 'cheese'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                categoryCode: 'vegetables'
            })
        );

        const results = await repository.search({
            categoryCode: 'cheese'
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_1);
    });

    test('searches products by allergen', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                allergenCodes: ['milk']
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                allergenCodes: []
            })
        );

        const results = await repository.search({
            allergenCode: 'milk'
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_1);
    });

    test('searches products by pizza component type', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                pizzaComponentTypeCode: 'cheese-type'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                pizzaComponentTypeCode: 'sauce-type'
            })
        );

        const results = await repository.search({
            pizzaComponentTypeCode: 'cheese-type'
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_1);
    });

    test('filters active and inactive products', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                active: true
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                active: false
            })
        );

        const active = await repository.search({
            active: true
        });

        const inactive = await repository.search({
            active: false
        });

        assert.equal(active.length, 1);
        assert.equal(active[0].id, PRODUCT_ID_1);

        assert.equal(inactive.length, 1);
        assert.equal(inactive[0].id, PRODUCT_ID_2);
    });

    test('filters directly sellable products', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                isSellable: true,
                sellingInformation: {
                    price: 5
                }
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                isSellable: false
            })
        );

        const results = await repository.search({
            isSellable: true
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_1);
    });

    test('filters stock-controlled products', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                stockInformation: {
                    stockUnits: 10
                }
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                stockInformation: null
            })
        );

        const results = await repository.search({
            stockControlled: true
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_1);
    });

    test('filters pizza components', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                pizzaComponentTypeCode: 'cheese-type'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                pizzaComponentTypeCode: null,
                isSellable: true,
                sellingInformation: { price: 2.5 }
            })
        );

        const results = await repository.search({
            isPizzaComponent: true
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_1);
    });

    test('filters non-pizza components', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                pizzaComponentTypeCode: 'cheese-type'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                pizzaComponentTypeCode: null,
                isSellable: true,
                sellingInformation: { price: 2.5 }
            })
        );

        const results = await repository.search({
            isPizzaComponent: false
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].id, PRODUCT_ID_2);
    });

    test(
        'combines pizza component type and isPizzaComponent filters',
        async () => {
            await repository.create(
                makeProduct({
                    id: PRODUCT_ID_1,
                    pizzaComponentTypeCode: 'cheese-type'
                })
            );

            await repository.create(
                makeProduct({
                    id: PRODUCT_ID_2,
                    pizzaComponentTypeCode: 'sauce-type'
                })
            );

            await repository.create(
                makeProduct({
                    id: PRODUCT_ID_3,
                    pizzaComponentTypeCode: null,
                    isSellable: true,
                    sellingInformation: { price: 2.5 }
                })
            );

            const results = await repository.search({
                pizzaComponentTypeCode: 'cheese-type',
                isPizzaComponent: true
            });

            assert.equal(results.length, 1);
            assert.equal(results[0].id, PRODUCT_ID_1);
        }
    );

    test('filters predefined pizzas and other products', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1
            })
        );

        await repository.create(
            makeProduct({
                id: PIZZA_ID,
                name: 'Margherita',
                description: 'Pizza Margherita',
                isSellable: true,
                stockInformation: null,
                pizzaComponentTypeCode: null,
                defaultPizzaConfiguration: {
                    components: [PRODUCT_ID_1]
                }
            })
        );

        const pizzas = await repository.search({
            isPredefinedPizza: 'true'
        });

        assert.deepEqual(pizzas.map(product => product.id), [PIZZA_ID]);

        const others = await repository.search({
            isPredefinedPizza: 'false'
        });

        assert.deepEqual(others.map(product => product.id), [PRODUCT_ID_1]);
    });

    test('supports pagination', async () => {
        await repository.create(
            makeProduct({
                id: PRODUCT_ID_1,
                name: 'A'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_2,
                name: 'B'
            })
        );

        await repository.create(
            makeProduct({
                id: PRODUCT_ID_3,
                name: 'C'
            })
        );

        const results = await repository.search({
            limit: 1,
            skip: 1
        });

        assert.equal(results.length, 1);
        assert.equal(results[0].name, 'B');
    });

    test(
        'generic update does not overwrite a concurrent stock adjustment',
        async () => {
            await repository.create(makeProduct());

            const staleProduct =
                await repository.findById(PRODUCT_ID_1);

            await repository.adjustStock(PRODUCT_ID_1, 7);

            staleProduct.update({
                name: 'Mozzarella Premium'
            });

            const updated = await repository.update(staleProduct);

            assert.equal(updated.name, 'Mozzarella Premium');
            assert.equal(
                updated.stockInformation.stockUnits.value,
                27
            );

            const stored = await ProductModel.findById(PRODUCT_ID_1);

            assert.equal(stored.stockInformation.stockUnits, 27);
        }
    );

    test('enables stock control with an initial quantity', async () => {
        await repository.create(
            makeProduct({
                stockInformation: null
            })
        );

        const product = await repository.findById(PRODUCT_ID_1);

        product.update({
            stockInformation: {
                stockUnits: 15
            }
        });

        const updated = await repository.update(
            product,
            {
                stockTransition: 'enable'
            }
        );

        assert.equal(
            updated.stockInformation.stockUnits.value,
            15
        );

        const stored = await ProductModel.findById(PRODUCT_ID_1);

        assert.equal(stored.stockInformation.stockUnits, 15);
    });

    test('disables stock control explicitly', async () => {
        await repository.create(makeProduct());

        const product = await repository.findById(PRODUCT_ID_1);

        product.update({
            stockInformation: null
        });

        const updated = await repository.update(
            product,
            {
                stockTransition: 'disable'
            }
        );

        assert.equal(updated.stockInformation, null);

        const stored = await ProductModel.findById(PRODUCT_ID_1);

        assert.equal(stored.stockInformation, null);
    });

    test('generic update cannot directly overwrite stock units', async () => {
        await repository.create(makeProduct());

        const product = await repository.findById(PRODUCT_ID_1);

        product.update({
            stockInformation: {
                stockUnits: 999
            }
        });

        const updated = await repository.update(product);

        assert.equal(
            updated.stockInformation.stockUnits.value,
            20
        );

        const stored = await ProductModel.findById(PRODUCT_ID_1);

        assert.equal(stored.stockInformation.stockUnits, 20);
    });

    test('rejects an invalid stock transition', async () => {
        await repository.create(makeProduct());

        const product = await repository.findById(PRODUCT_ID_1);

        await assert.rejects(
            () => repository.update(
                product,
                {
                    stockTransition: 'invalid'
                }
            ),
            /Invalid stock control transition/
        );
    });

    test(
        'rejects enabling stock control when already enabled',
        async () => {
            await repository.create(makeProduct());

            const product = await repository.findById(PRODUCT_ID_1);

            await assert.rejects(
                () => repository.update(
                    product,
                    {
                        stockTransition: 'enable'
                    }
                ),
                /Product stock control state changed/
            );
        }
    );

    test(
        'rejects disabling stock control when already disabled',
        async () => {
            await repository.create(
                makeProduct({
                    stockInformation: null
                })
            );

            const product = await repository.findById(PRODUCT_ID_1);

            await assert.rejects(
                () => repository.update(
                    product,
                    {
                        stockTransition: 'disable'
                    }
                ),
                /Stock information must be null|Product stock control state changed/
            );
        }
    );

    test('returns an empty array when no products match', async () => {
        await repository.create(makeProduct());

        const results = await repository.search({
            name: 'Nonexistent'
        });

        assert.deepEqual(results, []);
    });
});
