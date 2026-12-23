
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

const ValidationError = require(
    '../../../src/application/errors/ValidationError'
);

const NotFoundError = require(
    '../../../src/application/errors/NotFoundError'
);

const ConflictError = require(
    '../../../src/application/errors/ConflictError'
);

const PRODUCT_ID = '123e4567-e89b-42d3-a456-426614174001';
const SECOND_ID = '123e4567-e89b-42d3-a456-426614174002';
const MISSING_ID = '123e4567-e89b-42d3-a456-426614174099';

describe('BCK09 - Stock Repository Integration', () => {
    let mongoServer;
    let repository;

    function makeProduct(overrides = {}) {
        return new Product({
            id: PRODUCT_ID,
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
        return repository.create(makeProduct(overrides));
    }

    async function persistedStock(id = PRODUCT_ID) {
        const document = await ProductModel.findById(id);

        assert.ok(document);

        return document.stockInformation?.stockUnits;
    }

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

    describe('Atomic stock adjustment', () => {
        test('increases stock and persists the result', async () => {
            await createProduct();

            const result = await repository.adjustStock(
                PRODUCT_ID,
                5
            );

            assert.equal(
                result.stockInformation.stockUnits.value,
                25
            );

            assert.equal(await persistedStock(), 25);
        });

        test('decreases stock and persists the result', async () => {
            await createProduct();

            const result = await repository.adjustStock(
                PRODUCT_ID,
                -7
            );

            assert.equal(
                result.stockInformation.stockUnits.value,
                13
            );

            assert.equal(await persistedStock(), 13);
        });

        test('allows stock to reach zero', async () => {
            await createProduct();

            const result = await repository.adjustStock(
                PRODUCT_ID,
                -20
            );

            assert.equal(
                result.stockInformation.stockUnits.value,
                0
            );

            assert.equal(await persistedStock(), 0);
        });

        test('allows increasing stock from zero', async () => {
            await createProduct({
                stockInformation: { stockUnits: 0 }
            });

            const result = await repository.adjustStock(
                PRODUCT_ID,
                3
            );

            assert.equal(
                result.stockInformation.stockUnits.value,
                3
            );

            assert.equal(await persistedStock(), 3);
        });

        test(
            'rejects insufficient stock without changing MongoDB',
            async () => {
                await createProduct();

                await assert.rejects(
                    () => repository.adjustStock(
                        PRODUCT_ID,
                        -21
                    ),
                    ConflictError
                );

                assert.equal(await persistedStock(), 20);
            }
        );

        test('rejects a missing product', async () => {
            await assert.rejects(
                () => repository.adjustStock(
                    MISSING_ID,
                    5
                ),
                NotFoundError
            );
        });

        test('rejects a product without stock control', async () => {
            await createProduct({
                stockInformation: null
            });

            await assert.rejects(
                () => repository.adjustStock(
                    PRODUCT_ID,
                    5
                ),
                ValidationError
            );

            assert.equal(
                await persistedStock(),
                undefined
            );
        });

        test('rejects invalid adjustment values', async () => {
            await createProduct();

            const invalidDeltas = [
                0,
                1.5,
                NaN,
                Infinity,
                '5',
                null,
                undefined,
                Number.MAX_SAFE_INTEGER + 1
            ];

            for (const delta of invalidDeltas) {
                await assert.rejects(
                    () => repository.adjustStock(
                        PRODUCT_ID,
                        delta
                    ),
                    ValidationError
                );
            }

            assert.equal(await persistedStock(), 20);
        });

        test('allows reaching the maximum safe integer', async () => {
            await createProduct({
                stockInformation: {
                    stockUnits: Number.MAX_SAFE_INTEGER - 1
                }
            });

            const result = await repository.adjustStock(
                PRODUCT_ID,
                1
            );

            assert.equal(
                result.stockInformation.stockUnits.value,
                Number.MAX_SAFE_INTEGER
            );

            assert.equal(
                await persistedStock(),
                Number.MAX_SAFE_INTEGER
            );
        });

        test(
            'rejects stock overflow without changing MongoDB',
            async () => {
                await createProduct({
                    stockInformation: {
                        stockUnits: Number.MAX_SAFE_INTEGER
                    }
                });

                await assert.rejects(
                    () => repository.adjustStock(
                        PRODUCT_ID,
                        1
                    ),
                    ConflictError
                );

                assert.equal(
                    await persistedStock(),
                    Number.MAX_SAFE_INTEGER
                );
            }
        );

        test('does not modify unrelated products', async () => {
            await createProduct();

            await createProduct({
                id: SECOND_ID,
                name: 'Tomate',
                stockInformation: { stockUnits: 50 }
            });

            await repository.adjustStock(PRODUCT_ID, 5);

            assert.equal(
                await persistedStock(PRODUCT_ID),
                25
            );

            assert.equal(
                await persistedStock(SECOND_ID),
                50
            );
        });

        test(
            'prevents stock adjustment after stock control is disabled',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 20 }
                });

                const product = await repository.findById(
                    PRODUCT_ID
                );

                product.update({
                    stockInformation: null
                });

                await repository.update(product, {
                    stockTransition: 'disable',
                    expectedVersion: product.version
                });

                await assert.rejects(
                    () => repository.adjustStock(
                        PRODUCT_ID,
                        5
                    ),
                    ValidationError
                );

                const stored = await ProductModel.findById(
                    PRODUCT_ID
                );

                assert.equal(stored.stockInformation, null);
            }
        );
    });

    describe('Concurrency', () => {
        test(
            'handles concurrent increases without lost updates',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 0 }
                });

                const operations = Array.from(
                    { length: 20 },
                    () => repository.adjustStock(
                        PRODUCT_ID,
                        1
                    )
                );

                await Promise.all(operations);

                assert.equal(
                    await persistedStock(),
                    20
                );
            }
        );

        test(
            'handles concurrent decreases without negative stock',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 5 }
                });

                const results = await Promise.allSettled(
                    Array.from(
                        { length: 10 },
                        () => repository.adjustStock(
                            PRODUCT_ID,
                            -1
                        )
                    )
                );

                const successes = results.filter(
                    result => result.status === 'fulfilled'
                );

                const failures = results.filter(
                    result => result.status === 'rejected'
                );

                assert.equal(successes.length, 5);
                assert.equal(failures.length, 5);

                assert.ok(
                    failures.every(
                        result =>
                            result.reason instanceof ConflictError
                    )
                );

                assert.equal(await persistedStock(), 0);
            }
        );

        test(
            'handles simultaneous increases and decreases',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 50 }
                });

                const operations = [
                    ...Array.from(
                        { length: 10 },
                        () => repository.adjustStock(
                            PRODUCT_ID,
                            2
                        )
                    ),
                    ...Array.from(
                        { length: 10 },
                        () => repository.adjustStock(
                            PRODUCT_ID,
                            -1
                        )
                    )
                ];

                await Promise.all(operations);

                assert.equal(await persistedStock(), 60);
            }
        );

        test(
            'allows only one concurrent decrease of the last stock unit',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 1 }
                });

                const results = await Promise.allSettled([
                    repository.adjustStock(PRODUCT_ID, -1),
                    repository.adjustStock(PRODUCT_ID, -1)
                ]);

                const successes = results.filter(
                    result => result.status === 'fulfilled'
                );

                const failures = results.filter(
                    result => result.status === 'rejected'
                );

                assert.equal(
                    successes.length,
                    1,
                    'Only one manager can consume the last unit.'
                );

                assert.equal(
                    failures.length,
                    1,
                    'The other manager must be rejected.'
                );

                assert.ok(
                    failures[0].reason instanceof ConflictError
                );

                assert.equal(
                    successes[0].value.stockInformation
                        .stockUnits.value,
                    0
                );

                assert.equal(await persistedStock(), 0);
            }
        );

        test(
            'preserves stock consistency when concurrent adjustments conflict',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 3 }
                });

                const deltas = [
                    -2,
                    -2,
                    -2,
                    1,
                    1
                ];

                const results = await Promise.allSettled(
                    deltas.map(delta =>
                        repository.adjustStock(
                            PRODUCT_ID,
                            delta
                        )
                    )
                );

                const successfulDeltas = [];

                results.forEach((result, index) => {
                    if (result.status === 'fulfilled') {
                        successfulDeltas.push(deltas[index]);
                    } else {
                        assert.ok(
                            result.reason instanceof ConflictError
                        );
                    }
                });

                assert.equal(
                    results[3].status,
                    'fulfilled'
                );

                assert.equal(
                    results[4].status,
                    'fulfilled'
                );

                assert.ok(
                    results.some(
                        result => result.status === 'rejected'
                    ),
                    'At least one adjustment should be rejected.'
                );

                const expectedStock =
                    3 + successfulDeltas.reduce(
                        (sum, delta) => sum + delta,
                        0
                    );

                assert.equal(
                    await persistedStock(),
                    expectedStock
                );

                assert.ok(expectedStock >= 0);
            }
        );

        test(
            'preserves concurrent stock adjustments during a generic product update',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 20 }
                });

                const managerProduct =
                    await repository.findById(PRODUCT_ID);

                const initialVersion = managerProduct.version;

                managerProduct.update({
                    name: 'Mozzarella Premium'
                });

                const operations = [
                    repository.update(
                        managerProduct,
                        {
                            expectedVersion: initialVersion
                        }
                    ),
                    ...Array.from(
                        { length: 10 },
                        () => repository.adjustStock(
                            PRODUCT_ID,
                            1
                        )
                    ),
                    ...Array.from(
                        { length: 5 },
                        () => repository.adjustStock(
                            PRODUCT_ID,
                            -1
                        )
                    )
                ];

                const results = await Promise.allSettled(
                    operations
                );

                assert.ok(
                    results.every(
                        result => result.status === 'fulfilled'
                    ),
                    'The product update and stock adjustments should all succeed.'
                );

                const document = await ProductModel.findById(
                    PRODUCT_ID
                );

                assert.equal(
                    document.name,
                    'Mozzarella Premium'
                );

                assert.equal(
                    document.stockInformation.stockUnits,
                    25
                );

                // Stock adjustments use their own atomic conditions, so they do not increment __v.
                assert.equal(
                    document.__v,
                    initialVersion + 1
                );
            }
        );

        test(
            'keeps stock consistent when disabling stock control and adjusting stock concurrently',
            async () => {
                await createProduct({
                    stockInformation: { stockUnits: 20 }
                });

                const product = await repository.findById(
                    PRODUCT_ID
                );

                product.update({
                    stockInformation: null
                });

                const results = await Promise.allSettled([
                    repository.update(product, {
                        stockTransition: 'disable',
                        expectedVersion: product.version
                    }),
                    repository.adjustStock(
                        PRODUCT_ID,
                        5
                    )
                ]);

                const disableResult = results[0];
                const adjustmentResult = results[1];

                assert.equal(
                    disableResult.status,
                    'fulfilled'
                );

                assert.equal(
                    disableResult.value.stockInformation,
                    null
                );

                // Either order is valid: the adjustment runs before stock control is disabled, or is rejected after.
                if (adjustmentResult.status === 'fulfilled') {
                    assert.equal(
                        adjustmentResult.value.stockInformation
                            .stockUnits.value,
                        25
                    );
                } else {
                    assert.ok(
                        adjustmentResult.reason instanceof ValidationError
                    );
                }

                const stored = await ProductModel.findById(
                    PRODUCT_ID
                );

                assert.equal(
                    stored.stockInformation,
                    null
                );
            }
        );
    });

    describe('Stock search', () => {
        test('returns only stock-controlled products', async () => {
            await createProduct();

            await createProduct({
                id: SECOND_ID,
                name: 'Produto sem stock',
                stockInformation: null
            });

            const results = await repository.search({
                stockControlled: true
            });

            assert.equal(results.length, 1);
            assert.equal(results[0].id, PRODUCT_ID);
        });

        test('includes products with zero stock', async () => {
            await createProduct({
                stockInformation: { stockUnits: 0 }
            });

            const results = await repository.search({
                stockControlled: true
            });

            assert.equal(results.length, 1);

            assert.equal(
                results[0].stockInformation.stockUnits.value,
                0
            );
        });
    });
});
