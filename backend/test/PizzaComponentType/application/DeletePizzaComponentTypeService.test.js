const ConflictError = require('../../../src/application/errors/ConflictError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');

const DeletePizzaComponentTypeService = require(
    '../../../src/application/pizzaComponentType/DeletePizzaComponentTypeService'
);

describe('BCK07 - DeletePizzaComponentTypeService', () => {
    let repository;
    let service;

    const validData = {
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const makeType = () =>
        new PizzaComponentType({
            code: 'TOPPING',
            ...validData
        });

    beforeEach(() => {
        repository = {
            findById: mock.fn(),
            isReferenced: mock.fn(),
            deleteById: mock.fn()
        };

        service = new DeletePizzaComponentTypeService(repository);
    });

    test('prevents deleting a referenced type', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );
        repository.isReferenced.mock.mockImplementation(
            async () => true
        );

        await assert.rejects(
            service.execute('TOPPING'),
            ConflictError
        );

        assert.strictEqual(repository.deleteById.mock.callCount(), 0);
    });

    test('deletes an unreferenced type', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );
        repository.isReferenced.mock.mockImplementation(
            async () => false
        );

        await service.execute('TOPPING');

        assert.deepStrictEqual(
            repository.deleteById.mock.calls[0].arguments,
            ['TOPPING']
        );
    });

    test('rejects deleting a nonexistent type', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute('missing'),
            NotFoundError
        );

        assert.strictEqual(repository.isReferenced.mock.callCount(), 0);
        assert.strictEqual(repository.deleteById.mock.callCount(), 0);
    });
});
