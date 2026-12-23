const NotFoundError = require('../../../src/application/errors/NotFoundError');
const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');

const GetPizzaComponentTypeByIdService = require(
    '../../../src/application/pizzaComponentType/GetPizzaComponentTypeByIdService'
);

describe('BCK07 - GetPizzaComponentTypeByIdService', () => {
    let repository;
    let service;

    const validData = {
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const makeType = (id = 'TOPPING') =>
        new PizzaComponentType({
            code: id,
            ...validData
        });

    beforeEach(() => {
        repository = {
            findById: mock.fn()
        };

        service = new GetPizzaComponentTypeByIdService(repository);
    });

    test('finds a component type by ID', async () => {
        repository.findById.mock.mockImplementation(
            async () => makeType()
        );

        const result = await service.execute('TOPPING');

        assert.strictEqual(result.code, 'TOPPING');
        assert.deepStrictEqual(
            repository.findById.mock.calls[0].arguments,
            ['TOPPING']
        );
    });

    test('returns 404 when component type does not exist', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute('missing'),
            NotFoundError
        );
    });
});
