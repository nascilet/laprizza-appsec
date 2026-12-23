const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const Allergen = require('../../../src/domain/allergen/Allergen');
const DeleteAllergenService = require(
    '../../../src/application/allergen/DeleteAllergenService'
);

describe('BCK04 - DeleteAllergenService', () => {
    let repository;
    let service;

    beforeEach(() => {
        repository = {
            findById: mock.fn(async () => new Allergen({ code: 'MILK', name: 'Sésamo' })),
            isReferenced: mock.fn(async () => false),
            deleteById: mock.fn()
        };

        service = new DeleteAllergenService(repository);
    });

    test('deletes an unreferenced allergen', async () => {
        await service.execute('MILK');

        assert.deepStrictEqual(repository.deleteById.mock.calls[0].arguments, ['MILK']);
    });

    test('prevents deleting an allergen referenced by products', async () => {
        repository.isReferenced.mock.mockImplementation(async () => true);

        await assert.rejects(service.execute('MILK'), { code: 'CONFLICT' });

        assert.strictEqual(repository.deleteById.mock.callCount(), 0);
    });

    test('rejects deleting a nonexistent allergen', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(service.execute('missing'), { code: 'NOT_FOUND' });

        assert.strictEqual(repository.isReferenced.mock.callCount(), 0);
        assert.strictEqual(repository.deleteById.mock.callCount(), 0);
    });
});
