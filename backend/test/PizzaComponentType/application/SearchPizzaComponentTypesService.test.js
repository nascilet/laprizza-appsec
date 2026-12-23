const ValidationError = require('../../../src/application/errors/ValidationError');
const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');

const SearchPizzaComponentTypesService = require(
    '../../../src/application/pizzaComponentType/SearchPizzaComponentTypesService'
);

describe('BCK07 - SearchPizzaComponentTypesService', () => {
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
            search: mock.fn()
        };

        service = new SearchPizzaComponentTypesService(repository);
    });

    test('searches component types by name', async () => {
        repository.search.mock.mockImplementation(
            async () => [makeType()]
        );

        const result = await service.execute('Topping');

        assert.deepStrictEqual(
            repository.search.mock.calls[0].arguments,
            ['Topping']
        );
        assert.strictEqual(result.length, 1);
    });

    test('returns an empty list when no types match', async () => {
        repository.search.mock.mockImplementation(async () => []);

        const result = await service.execute('Unknown');

        assert.deepStrictEqual(result, []);
    });

    test('returns all component types without a name filter', async () => {
        repository.search.mock.mockImplementation(
            async () => [makeType()]
        );

        const result = await service.execute();

        assert.strictEqual(result.length, 1);
        assert.deepStrictEqual(
            repository.search.mock.calls[0].arguments,
            [undefined]
        );
    });

    test('rejects invalid name filters', async () => {
        for (const name of ['', '   ', 123, null]) {
            await assert.rejects(
                service.execute(name),
                ValidationError
            );
        }

        assert.strictEqual(repository.search.mock.callCount(), 0);
    });
});
