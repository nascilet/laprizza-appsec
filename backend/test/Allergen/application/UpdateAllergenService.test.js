const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const Allergen = require('../../../src/domain/allergen/Allergen');
const UpdateAllergenService = require(
    '../../../src/application/allergen/UpdateAllergenService'
);

describe('BCK04 - UpdateAllergenService', () => {
    let repository;
    let service;

    beforeEach(() => {
        repository = {
            findById: mock.fn(async () => new Allergen({ code: 'MILK', name: 'Leite' })),
            findByName: mock.fn(async () => null),
            search: mock.fn(async () => [new Allergen({ code: 'MILK', name: 'Leite' })]),
            save: mock.fn(async allergen => allergen)
        };

        service = new UpdateAllergenService(repository);
    });

    test('renames an allergen keeping its identifier', async () => {
        const result = await service.execute('MILK', { name: 'Leite e derivados' });

        assert.deepStrictEqual(
            result.toJSON(),
            { code: 'MILK', name: 'Leite e derivados', euCode: 'milk' }
        );
    });

    test('allows changing only the letter case of its own name', async () => {
        repository.findByName.mock.mockImplementation(
            async () => new Allergen({ code: 'MILK', name: 'Leite' })
        );

        const result = await service.execute('MILK', { name: 'LEITE' });

        assert.strictEqual(result.name, 'LEITE');
    });

    test('rejects the name of another allergen', async () => {
        repository.findByName.mock.mockImplementation(
            async () => new Allergen({ code: 'EGGS', name: 'Ovos' })
        );

        await assert.rejects(
            service.execute('MILK', { name: 'ovos' }),
            { code: 'CONFLICT' }
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('rejects renaming to an EU allergen that already exists', async () => {
        repository.search.mock.mockImplementation(async () => [
            new Allergen({ code: 'MILK', name: 'Leite' }),
            new Allergen({ code: 'EGGS', name: 'Eggs' })
        ]);

        await assert.rejects(
            service.execute('MILK', { name: 'Ovos' }),
            { code: 'CONFLICT' }
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('rejects an invalid name', async () => {
        await assert.rejects(
            service.execute('MILK', { name: '' }),
            { name: 'DomainValidationError' }
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });

    test('rejects a nonexistent allergen', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute('missing', { name: 'Ovos' }),
            { code: 'NOT_FOUND' }
        );

        assert.strictEqual(repository.save.mock.callCount(), 0);
    });
});
