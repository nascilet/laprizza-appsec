const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const SearchAllergensService = require(
    '../../../src/application/allergen/SearchAllergensService'
);

describe('BCK04 - SearchAllergensService', () => {
    test('searches by a trimmed name', async () => {
        const repository = { search: mock.fn(async () => []) };

        await new SearchAllergensService(repository).execute('  Lei ');

        assert.deepStrictEqual(repository.search.mock.calls[0].arguments, ['Lei']);
    });

    test('lists all allergens without a name filter', async () => {
        const repository = { search: mock.fn(async () => []) };

        await new SearchAllergensService(repository).execute(undefined);

        assert.deepStrictEqual(repository.search.mock.calls[0].arguments, [undefined]);
    });
});
