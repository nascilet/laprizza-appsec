const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const Allergen = require('../../../src/domain/allergen/Allergen');

describe('BCK04 - Allergen Domain', () => {
    test('creates a valid allergen', () => {
        const allergen = Allergen.create({ name: 'Glúten' });

        assert.deepStrictEqual(allergen.toJSON(), { code: 'GLUTEN', name: 'Glúten', euCode: 'gluten' });
    });

    test('normalizes spaces in the name', () => {
        const allergen = Allergen.create({ name: '  Frutos   de casca rija ' });

        assert.strictEqual(allergen.name, 'Frutos de casca rija');
    });

    test('rejects a missing or empty name', () => {
        for (const name of [undefined, null, '', '   ', 123]) {
            assert.throws(
                () => Allergen.create({ name }),
                { name: 'DomainValidationError' }
            );
        }
    });

    test('accepts a name with the maximum length', () => {
        const name = 'x'.repeat(Allergen.NAME_MAX_LENGTH);

        assert.strictEqual(Allergen.create({ name }).name, name);
    });

    test('rejects a name longer than the maximum length', () => {
        assert.throws(
            () => Allergen.create({ name: 'x'.repeat(Allergen.NAME_MAX_LENGTH + 1) }),
            { name: 'DomainValidationError' }
        );
    });

    test('renames keeping the identifier', () => {
        const allergen = new Allergen({ code: 'MILK', name: 'Leite' });

        allergen.rename('Leite e derivados');

        assert.deepStrictEqual(
            allergen.toJSON(),
            { code: 'MILK', name: 'Leite e derivados', euCode: 'milk' }
        );
    });

    test('recognises an EU allergen by its English or Portuguese name', () => {
        const cases = [
            ['Gluten', 'gluten'],
            ['GLÚTEN', 'gluten'],
            ['Amendoim', 'peanuts'],
            ['Peanuts', 'peanuts'],
            ['Frutos de casca rija', 'treeNuts'],
            ['Tree Nuts', 'treeNuts'],
            ['  sésamo ', 'sesame'],
            ['Sulphites', 'sulphites'],
            ['Moluscos', 'molluscs']
        ];

        for (const [name, code] of cases) {
            assert.strictEqual(Allergen.create({ name }).euCode, code, name);
        }
    });

    test('leaves the code empty for an allergen outside the EU list', () => {
        assert.strictEqual(Allergen.create({ name: 'Kiwi' }).euCode, null);
    });

    test('updates the translation code when renamed, but never the identity', () => {
        const allergen = new Allergen({ code: 'EGGS', name: 'Ovos' });

        allergen.rename('Kiwi');
        assert.strictEqual(allergen.euCode, null);

        allergen.rename('Peixe');
        assert.strictEqual(allergen.euCode, 'fish');
        assert.strictEqual(allergen.code, 'EGGS');
    });

    // ADR-0024: the identity is a business code chosen by the domain.
    test('an EU allergen is identified by its EU code, whatever the language', () => {
        for (const [name, id] of [['Amendoim', 'PEANUTS'], ['Tree nuts', 'TREE_NUTS'], ['Sésamo', 'SESAME']]) {
            assert.strictEqual(Allergen.create({ name }).code, id, name);
        }
    });

    test('another allergen is identified by a code obtained from its name, or a given one', () => {
        assert.strictEqual(Allergen.create({ name: 'Pinhões' }).code, 'PINHOES');
        assert.strictEqual(Allergen.create({ name: 'Kiwi', code: 'KIWI_FRUIT' }).code, 'KIWI_FRUIT');
    });

    test('rejects an invalid code', () => {
        for (const id of ['gluten', '1ABC', 'A-B', '', null, 'A'.repeat(41)]) {
            assert.throws(() => new Allergen({ code: id, name: 'Gluten' }), { name: 'DomainValidationError' }, String(id));
        }
    });

    test('keeps the previous name when renaming fails', () => {
        const allergen = new Allergen({ code: 'MILK', name: 'Leite' });

        assert.throws(() => allergen.rename('  '));
        assert.strictEqual(allergen.name, 'Leite');
    });
});
