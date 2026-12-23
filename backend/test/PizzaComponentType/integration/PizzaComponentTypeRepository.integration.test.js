
const {
    describe,
    test,
    before,
    beforeEach,
    afterEach,
    after
} = require('node:test');

const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const PizzaComponentType = require(
    '../../../src/domain/pizzaComponentType/PizzaComponentType'
);

const UpdatePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/UpdatePizzaComponentTypeService'
);

const MongoPizzaComponentTypeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaComponentTypeRepository'
);

const PizzaComponentTypeModel = require(
    '../../../src/infrastructure/database/models/PizzaComponentTypeModel'
);

const ProductModel = require(
    '../../../src/infrastructure/database/models/ProductModel'
);

describe('BCK07 - MongoPizzaComponentTypeRepository Integration', () => {
    let mongoServer;
    let repository;
    let updateService;

    const validData = {
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const makeType = (overrides = {}) =>
        PizzaComponentType.create({
            ...validData,
            ...overrides
        });

    before(async () => {
        mongoServer = await MongoMemoryServer.create();

        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        await PizzaComponentTypeModel.init();
        await ProductModel.init();

        repository = new MongoPizzaComponentTypeRepository();
        updateService = new UpdatePizzaComponentTypeService(
            repository
        );
    }, { timeout: 120000 });

    beforeEach(async () => {
        await PizzaComponentTypeModel.deleteMany({});
        await ProductModel.deleteMany({});
    });

    afterEach(async () => {
        if (mongoose.connection.readyState === 1) {
            await ProductModel.deleteMany({});
            await PizzaComponentTypeModel.deleteMany({});
        }
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    }, { timeout: 30000 });

    test('saves a component type in MongoDB', async () => {
        const saved = await repository.save(makeType());

        assert.ok(saved.code);
        assert.strictEqual(saved.name, 'Topping');

        const document = await PizzaComponentTypeModel.findById(
            saved.code
        );

        assert.notStrictEqual(document, null);
        assert.strictEqual(document.assemblyOrder, 4);
    });

    test('finds a component type by ID', async () => {
        const saved = await repository.save(makeType());
        const found = await repository.findById(saved.code);

        assert.notStrictEqual(found, null);
        assert.strictEqual(found.code, saved.code);
        assert.strictEqual(found.name, 'Topping');
    });

    test('returns null when an ID does not exist', async () => {
        const missingId = new mongoose.Types.ObjectId().toString();
        const result = await repository.findById(missingId);

        assert.strictEqual(result, null);
    });

    test('finds a component type by assembly order', async () => {
        await repository.save(makeType());

        const found = await repository.findByAssemblyOrder(4);

        assert.notStrictEqual(found, null);
        assert.strictEqual(found.name, 'Topping');
    });

    test('prevents duplicate assembly orders at database level', async () => {
        await repository.save(makeType());

        await assert.rejects(
            repository.save(
                makeType({
                    name: 'Cheese',
                    assemblyOrder: 4
                })
            ),
            { message: 'Assembly order already exists.' }
        );
    });

    test('searches component types by name', async () => {
        await repository.save(makeType());

        await repository.save(
            makeType({
                name: 'Cheese',
                assemblyOrder: 3,
                maxComponents: 1
            })
        );

        const results = await repository.search('Top');

        assert.strictEqual(results.length, 1);
        assert.strictEqual(results[0].name, 'Topping');
    });

    test('returns an empty list when no type matches', async () => {
        const results = await repository.search('Nonexistent');

        assert.deepStrictEqual(results, []);
    });

    test('updates an existing component type in MongoDB', async () => {
        const saved = await repository.save(makeType());

        saved.update({
            name: 'Extra Topping',
            assemblyOrder: 5,
            minComponents: 0,
            maxComponents: 3
        });

        await repository.save(saved);

        const found = await repository.findById(saved.code);

        assert.strictEqual(found.name, 'Extra Topping');
        assert.strictEqual(found.assemblyOrder, 5);
        assert.strictEqual(found.maxComponents, 3);

        const count = await PizzaComponentTypeModel.countDocuments();

        assert.strictEqual(count, 1);
    });

    test(
        'does not overwrite a component type updated from a stale version',
        async () => {
            const saved = await repository.save(makeType());

            const managerA = await repository.findById(saved.code);
            const managerB = await repository.findById(saved.code);

            managerA.update({
                minComponents: 1
            });

            await repository.save(managerA);

            managerB.update({
                minComponents: 2
            });

            await assert.rejects(
                () => repository.save(managerB)
            );

            const persisted = await repository.findById(saved.code);

            assert.strictEqual(persisted.minComponents, 1);

            const document = await PizzaComponentTypeModel.findById(
                saved.code
            );

            assert.strictEqual(document.minComponents, 1);
        }
    );

    test(
        'does not silently overwrite a concurrent cardinality update',
        async () => {
            const type = await repository.save(
                makeType()
            );

            // Barrier: both operations pass the cardinality check before either saves,
            // to reproduce the race.
            let waiting = 0;
            let releaseBoth;

            const barrier = new Promise(resolve => {
                releaseBoth = resolve;
            });

            const originalCheck =
                repository.hasPredefinedPizzaCardinalityViolation
                    .bind(repository);

            repository.hasPredefinedPizzaCardinalityViolation =
                async (...args) => {
                    const result = await originalCheck(...args);

                    waiting += 1;

                    if (waiting === 2) {
                        releaseBoth();
                    }

                    await barrier;

                    return result;
                };

            try {
                const results = await Promise.allSettled([
                    updateService.execute(type.code, {
                        minComponents: 1
                    }),
                    updateService.execute(type.code, {
                        minComponents: 2
                    })
                ]);

                const successful = results.filter(
                    result => result.status === 'fulfilled'
                );

                const rejected = results.filter(
                    result => result.status === 'rejected'
                );

                assert.strictEqual(
                    successful.length,
                    1,
                    'Exactly one concurrent update should succeed.'
                );

                assert.strictEqual(
                    rejected.length,
                    1,
                    'One concurrent update should be rejected.'
                );

                const persisted = await repository.findById(
                    type.code
                );

                assert.strictEqual(
                    persisted.minComponents,
                    successful[0].value.minComponents,
                    'The persisted value must match the successful update.'
                );

                assert.ok(
                    [1, 2].includes(persisted.minComponents)
                );

                const document = await PizzaComponentTypeModel.findById(
                    type.code
                );

                assert.strictEqual(
                    document.minComponents,
                    persisted.minComponents
                );
            } finally {
                repository.hasPredefinedPizzaCardinalityViolation =
                    originalCheck;
            }
        },
        { timeout: 10000 }
    );

    test(
        'detects predefined pizzas that violate a new minimum cardinality',
        async () => {
            const type = await repository.save(makeType());

            await ProductModel.create({
                _id: 'pizza-min-1',
                name: 'Pizza sem Topping',
                description: 'Pizza predefinida sem toppings',
                categoryCode: 'pizza-category',
                isSellable: true,
                active: true,
                defaultPizzaConfiguration: {
                    components: []
                }
            });

            const violation =
                await repository.hasPredefinedPizzaCardinalityViolation(
                    type.code,
                    1,
                    null
                );

            assert.strictEqual(violation, true);
        }
    );

    test(
        'detects predefined pizzas that violate a new maximum cardinality',
        async () => {
            const type = await repository.save(makeType());

            await ProductModel.create([
                {
                    _id: 'topping-1',
                    name: 'Pepperoni',
                    description: 'Topping Pepperoni',
                    categoryCode: 'topping-category',
                    pizzaComponentTypeCode: type.code,
                    active: true
                },
                {
                    _id: 'topping-2',
                    name: 'Cogumelos',
                    description: 'Topping Cogumelos',
                    categoryCode: 'topping-category',
                    pizzaComponentTypeCode: type.code,
                    active: true
                }
            ]);

            await ProductModel.create({
                _id: 'pizza-max-1',
                name: 'Pizza Especial',
                description: 'Pizza com dois toppings',
                categoryCode: 'pizza-category',
                isSellable: true,
                active: true,
                defaultPizzaConfiguration: {
                    components: [
                        'topping-1',
                        'topping-2'
                    ]
                }
            });

            const violation =
                await repository.hasPredefinedPizzaCardinalityViolation(
                    type.code,
                    0,
                    1
                );

            assert.strictEqual(violation, true);
        }
    );

    test(
        'allows cardinality changes when all predefined pizzas remain valid',
        async () => {
            const type = await repository.save(makeType());

            await ProductModel.create({
                _id: 'topping-valid-1',
                name: 'Pepperoni',
                description: 'Topping Pepperoni',
                categoryCode: 'topping-category',
                pizzaComponentTypeCode: type.code,
                active: true
            });

            await ProductModel.create({
                _id: 'pizza-valid-1',
                name: 'Pizza Pepperoni',
                description: 'Pizza com um topping',
                categoryCode: 'pizza-category',
                isSellable: true,
                active: true,
                defaultPizzaConfiguration: {
                    components: ['topping-valid-1']
                }
            });

            const violation =
                await repository.hasPredefinedPizzaCardinalityViolation(
                    type.code,
                    1,
                    2
                );

            assert.strictEqual(violation, false);
        }
    );
});
