const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const Allergen = require('../../../src/domain/allergen/Allergen');
const GetAllergenByIdService = require(
    '../../../src/application/allergen/GetAllergenByIdService'
);

describe('BCK04 - GetAllergenByIdService', () => {
    test('returns an existing allergen', async () => {
        const repository = {
            findById: mock.fn(async () => new Allergen({ code: 'MILK', name: 'Ovos' }))
        };

        const result = await new GetAllergenByIdService(repository).execute('MILK');

        assert.strictEqual(result.name, 'Ovos');
        assert.deepStrictEqual(repository.findById.mock.calls[0].arguments, ['MILK']);
    });

    test('rejects a nonexistent allergen', async () => {
        const repository = { findById: mock.fn(async () => null) };

        await assert.rejects(
            new GetAllergenByIdService(repository).execute('missing'),
            { code: 'NOT_FOUND' }
        );
    });
});
