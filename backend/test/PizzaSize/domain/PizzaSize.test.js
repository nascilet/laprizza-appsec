const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const DomainValidationError = require(
    '../../../src/domain/errors/DomainValidationError'
);

describe('BCK06 - PizzaSize Domain', () => {
    test('creates a valid pizza size', () => {
        const pizzaSize = PizzaSize.create({ name: 'Medium' });

        assert.deepStrictEqual(pizzaSize.toJSON(), { code: 'MEDIUM', name: 'Medium' });
    });

    // ADR-0024: the identity is a business code chosen by the domain.
    test('is identified by a code obtained from its name, or a given one, never changed by a rename', () => {
        assert.strictEqual(PizzaSize.create({ name: 'Extra Large' }).code, 'EXTRA_LARGE');
        assert.strictEqual(PizzaSize.create({ name: 'Média', code: 'M' }).code, 'M');

        const size = PizzaSize.create({ name: 'Medium' });
        size.rename('Média');
        assert.strictEqual(size.code, 'MEDIUM');

        assert.throws(() => new PizzaSize({ code: 'medium', name: 'Medium' }), DomainValidationError);
    });

    test('normalizes spaces in the name', () => {
        const pizzaSize = PizzaSize.create({ name: '  Extra   Large ' });

        assert.strictEqual(pizzaSize.name, 'Extra Large');
    });

    test('rejects a missing or empty name', () => {
        for (const name of [undefined, null, '', '   ', 123]) {
            assert.throws(
                () => PizzaSize.create({ name }),
                DomainValidationError
            );
        }
    });

    test('rejects a name longer than 50 characters', () => {
        assert.throws(
            () => PizzaSize.create({ name: 'x'.repeat(51) }),
            DomainValidationError
        );
    });

    test('renames keeping the identifier', () => {
        const pizzaSize = new PizzaSize({ code: 'MEDIUM', name: 'Medium' });

        pizzaSize.rename('Média');

        assert.deepStrictEqual(pizzaSize.toJSON(), { code: 'MEDIUM', name: 'Média' });
    });

    test('keeps the previous name when renaming fails', () => {
        const pizzaSize = new PizzaSize({ code: 'MEDIUM', name: 'Medium' });

        assert.throws(() => pizzaSize.rename('  '), DomainValidationError);
        assert.strictEqual(pizzaSize.name, 'Medium');
    });
});