const ConflictError = require('../../../src/application/errors/ConflictError');
const ValidationError = require('../../../src/application/errors/ValidationError');
const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');

const CreatePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/CreatePizzaComponentTypeService'
);

describe('BCK07 - CreatePizzaComponentTypeService', () => {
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
            save: mock.fn(),
            findById: mock.fn(async () => null),
            findByAssemblyOrder: mock.fn()
        };

        service = new CreatePizzaComponentTypeService(repository);
    });

    test('creates a component type', async () => {
        repository.findByAssemblyOrder.mock.mockImplementation(async () => null);
        repository.save.mock.mockImplementation(async type => type);

        const result = await service.execute(validData);

        assert.strictEqual(result.name, 'Topping');
        assert.strictEqual(result.code, 'TOPPING');
        assert.deepStrictEqual(
            repository.findByAssemblyOrder.mock.calls[0].arguments,
            [4]
        );
        assert.strictEqual(repository.save.mock.callCount(), 1);
    });

    test('rejects duplicate assembly order on creation', async () => {
        repository.findByAssemblyOrder.mock.mockImplementation(
            async () => makeType()
        );

        await assert.rejects(
            service.execute({
                name: 'Another Type',
                assemblyOrder: 4,
                minComponents: 0,
                maxComponents: 1
            }),
            ConflictError
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('does not persist an invalid component type', async () => {
        await assert.rejects(
            service.execute({
                ...validData,
                minComponents: -1
            })
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('rejects invalid input', async () => {
        for (const data of [null, [], 'Topping']) {
            await assert.rejects(
                service.execute(data),
                ValidationError
            );
        }

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('rejects unsupported fields', async () => {
        await assert.rejects(
            service.execute({
                ...validData,
                id: 'TOPPING'
            }),
            ValidationError
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });
});
