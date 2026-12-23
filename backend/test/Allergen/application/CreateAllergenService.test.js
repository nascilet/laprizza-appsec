const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const Allergen = require('../../../src/domain/allergen/Allergen');
const CreateAllergenService = require(
    '../../../src/application/allergen/CreateAllergenService'
);

describe('BCK04 - CreateAllergenService', () => {
    let repository;
    let service;

    beforeEach(() => {
        repository = {
            findByName: mock.fn(async () => null),
            search: mock.fn(async () => []),
            findById: mock.fn(async () => null),
            create: mock.fn(async allergen => allergen)
        };

        service = new CreateAllergenService(repository);
    });

    test('creates an allergen', async () => {
        const result = await service.execute({ name: ' Glúten ' });

        assert.deepStrictEqual(result.toJSON(), { code: 'GLUTEN', name: 'Glúten', euCode: 'gluten' });
        assert.strictEqual(repository.create.mock.callCount(), 1);
    });

    // ADR-0024: the identity is chosen by the domain before anything is stored.
    test('uses a given code, or rejects a code already taken', async () => {
        assert.strictEqual((await service.execute({ name: 'Kiwi', code: 'KIWI_FRUIT' })).code, 'KIWI_FRUIT');

        repository.findById.mock.mockImplementation(async id => new Allergen({ code: id, name: 'Kiwi' }));
        await assert.rejects(service.execute({ name: 'Kiwi verde', code: 'KIWI_FRUIT' }), { code: 'CONFLICT' });
    });

    test('rejects a duplicated name', async () => {
        repository.findByName.mock.mockImplementation(
            async () => new Allergen({ code: 'GLUTEN_OLD', name: 'glúten' })
        );

        await assert.rejects(
            service.execute({ name: 'Glúten' }),
            { code: 'CONFLICT' }
        );

        assert.strictEqual(repository.create.mock.callCount(), 0);
    });

    test('rejects an EU allergen that exists under another name', async () => {
        repository.search.mock.mockImplementation(
            async () => [new Allergen({ code: 'PEANUTS_OLD', name: 'Peanuts' })]
        );

        await assert.rejects(
            service.execute({ name: 'Amendoim' }),
            { code: 'CONFLICT' }
        );

        assert.strictEqual(repository.create.mock.callCount(), 0);
    });

    test('creates an allergen outside the EU list without comparing codes', async () => {
        const result = await service.execute({ name: 'Kiwi' });

        assert.strictEqual(result.euCode, null);
        assert.strictEqual(repository.search.mock.callCount(), 0);
    });

    test('rejects an invalid name', async () => {
        await assert.rejects(
            service.execute({ name: '   ' }),
            { name: 'DomainValidationError' }
        );

        assert.strictEqual(repository.findByName.mock.callCount(), 0);
        assert.strictEqual(repository.create.mock.callCount(), 0);
    });
});
