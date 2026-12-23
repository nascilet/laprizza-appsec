const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const SearchPizzaSizesService = require(
    '../../../src/application/pizzaSize/SearchPizzaSizesService'
);

describe('BCK06 - SearchPizzaSizesService', () => {
    test('searches by a trimmed name', async () => {
        const repository = { search: mock.fn(async () => []) };

        await new SearchPizzaSizesService(repository).execute('  Med ');

        assert.deepStrictEqual(repository.search.mock.calls[0].arguments, ['Med']);
    });

    test('lists all pizza sizes without a name filter', async () => {
        const repository = { search: mock.fn(async () => []) };

        await new SearchPizzaSizesService(repository).execute(undefined);

        assert.deepStrictEqual(repository.search.mock.calls[0].arguments, [undefined]);
    });
});