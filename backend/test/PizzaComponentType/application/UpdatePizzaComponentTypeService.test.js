const ConflictError = require('../../../src/application/errors/ConflictError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ValidationError = require('../../../src/application/errors/ValidationError');
const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');

const UpdatePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/UpdatePizzaComponentTypeService'
);

describe('BCK07 - UpdatePizzaComponentTypeService', () => {
    let repository;
    let service;

    const validData = {
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const makeType = (id = 'TOPPING', overrides = {}) =>
        new PizzaComponentType({
            code: id,
            ...validData,
            ...overrides
        });

    beforeEach(() => {
        repository = {
            findById: mock.fn(),
            findByAssemblyOrder: mock.fn(),
            save: mock.fn(),
            hasPredefinedPizzaCardinalityViolation:
                mock.fn(async () => false)
        };

        service = new UpdatePizzaComponentTypeService(repository);
    });

    test('updates an existing component type', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.findByAssemblyOrder.mock.mockImplementation(
            async () => null
        );

        repository.save.mock.mockImplementation(
            async type => type
        );

        const result = await service.execute('TOPPING', {
            name: 'Extra Topping',
            assemblyOrder: 5,
            minComponents: 0,
            maxComponents: 3
        });

        assert.strictEqual(result.code, 'TOPPING');
        assert.strictEqual(result.name, 'Extra Topping');
        assert.strictEqual(result.assemblyOrder, 5);
        assert.strictEqual(result.maxComponents, 3);

        assert.strictEqual(
            repository.save.mock.callCount(),
            1
        );

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            1
        );
    });

    test('allows updating without changing assembly order', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.save.mock.mockImplementation(
            async type => type
        );

        const result = await service.execute('TOPPING', {
            name: 'Updated Topping'
        });

        assert.strictEqual(result.name, 'Updated Topping');
        assert.strictEqual(result.assemblyOrder, 4);

        assert.strictEqual(
            repository.findByAssemblyOrder.mock.callCount(),
            0
        );

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            0
        );
    });

    test('rejects duplicate assembly order on update', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.findByAssemblyOrder.mock.mockImplementation(
            async () => makeType('CHEESE', {
                name: 'Cheese',
                assemblyOrder: 3
            })
        );

        await assert.rejects(
            service.execute('TOPPING', {
                assemblyOrder: 3
            }),
            ConflictError
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );
    });

    test('rejects updating a nonexistent type', async () => {
        repository.findById.mock.mockImplementation(
            async () => null
        );

        await assert.rejects(
            service.execute('missing', {
                name: 'Cheese'
            }),
            NotFoundError
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );
    });

    test('rejects invalid changes', async () => {
        for (const changes of [null, [], 'Cheese', {}]) {
            await assert.rejects(
                service.execute('TOPPING', changes),
                ValidationError
            );
        }

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );
    });

    test('rejects unsupported fields', async () => {
        await assert.rejects(
            service.execute('TOPPING', {
                code: 'CHEESE'
            }),
            ValidationError
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );
    });

    test('allows setting an unbounded maximum', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType('TOPPING', {
                maxComponents: 3
            })
        );

        repository.save.mock.mockImplementation(
            async type => type
        );

        const result = await service.execute('TOPPING', {
            maxComponents: null
        });

        assert.strictEqual(result.maxComponents, null);

        assert.strictEqual(
            repository.save.mock.callCount(),
            1
        );

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            1
        );
    });

    test('does not persist an invalid update', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        await assert.rejects(
            service.execute('TOPPING', {
                minComponents: 3,
                maxComponents: 1
            })
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            0
        );
    });

    test('allows cardinality changes when existing pizzas remain valid', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.save.mock.mockImplementation(
            async type => type
        );

        repository.hasPredefinedPizzaCardinalityViolation.mock.mockImplementation(
            async () => false
        );

        const result = await service.execute('TOPPING', {
            minComponents: 1,
            maxComponents: 3
        });

        assert.strictEqual(result.minComponents, 1);
        assert.strictEqual(result.maxComponents, 3);

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            1
        );

        assert.deepStrictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.calls[0].arguments,
            ['TOPPING', 1, 3]
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            1
        );
    });

    test('rejects cardinality changes that invalidate predefined pizzas', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.hasPredefinedPizzaCardinalityViolation.mock.mockImplementation(
            async () => true
        );

        await assert.rejects(
            service.execute('TOPPING', {
                minComponents: 2
            }),
            ConflictError
        );

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            1
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );
    });

    test('does not check pizza cardinalities when only the name changes', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.save.mock.mockImplementation(
            async type => type
        );

        const result = await service.execute('TOPPING', {
            name: 'Extra Toppings'
        });

        assert.strictEqual(result.name, 'Extra Toppings');

        assert.strictEqual(
            repository.hasPredefinedPizzaCardinalityViolation.mock.callCount(),
            0
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            1
        );
    });

    test('does not persist when cardinality validation fails', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        repository.hasPredefinedPizzaCardinalityViolation.mock.mockImplementation(
            async () => {
                throw new Error('Database unavailable.');
            }
        );

        await assert.rejects(
            service.execute('TOPPING', {
                maxComponents: 2
            }),
            /Database unavailable/
        );

        assert.strictEqual(
            repository.save.mock.callCount(),
            0
        );
    });
});
