
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const PizzaComponentType = require(
    '../../../src/domain/pizzaComponentType/PizzaComponentType'
);

describe('BCK07 - PizzaComponentType Domain', () => {
    const validData = {
        code: 'TOPPING',
        name: 'Topping',
        assemblyOrder: 4,
        minComponents: 0,
        maxComponents: null
    };

    const { code: expectedId, ...expectedData } = validData;
    const expectedJSON = { code: expectedId, ...expectedData };

    test('creates a valid component type', () => {
        const type = new PizzaComponentType(validData);

        assert.deepStrictEqual(type.toJSON(), expectedJSON);
    });

    test('trims the name', () => {
        const type = new PizzaComponentType({
            ...validData,
            name: '  Topping  '
        });

        assert.strictEqual(type.name, 'Topping');
    });

    test('rejects a missing or empty name', () => {
        for (const name of [undefined, null, '', '   ', 123]) {
            assert.throws(
                () => new PizzaComponentType({ ...validData, name }),
                { message: 'Component type name is required.' }
            );
        }
    });

    test('rejects invalid assembly orders', () => {
        for (const assemblyOrder of [-1, 0, 1.5, '4', null]) {
            assert.throws(
                () => new PizzaComponentType({ ...validData, assemblyOrder }),
                { message: 'Assembly order must be a positive integer.' }
            );
        }
    });

    test('rejects invalid minimum cardinalities', () => {
        for (const minComponents of [-1, 0.5, '0', null]) {
            assert.throws(
                () => new PizzaComponentType({ ...validData, minComponents }),
                { message: 'Minimum components must be a non-negative integer.' }
            );
        }
    });

    test('rejects maximum smaller than minimum', () => {
        assert.throws(() => new PizzaComponentType({
            ...validData,
            minComponents: 2,
            maxComponents: 1
        }));
    });

    test('rejects invalid maximum cardinalities', () => {
        for (const maxComponents of [-1, 0.5, '3']) {
            assert.throws(() => new PizzaComponentType({
                ...validData,
                maxComponents
            }));
        }
    });

    test('allows an unbounded maximum', () => {
        const type = new PizzaComponentType({
            ...validData,
            minComponents: 2,
            maxComponents: null
        });

        assert.strictEqual(type.maxComponents, null);
    });

    test('allows minimum equal to maximum', () => {
        const type = new PizzaComponentType({
            ...validData,
            minComponents: 1,
            maxComponents: 1
        });

        assert.strictEqual(type.minComponents, 1);
        assert.strictEqual(type.maxComponents, 1);
    });

    test('updates a component type', () => {
        const type = new PizzaComponentType(validData);

        type.update({
            name: 'Cheese',
            assemblyOrder: 3,
            minComponents: 0,
            maxComponents: 1
        });

        assert.strictEqual(type.name, 'Cheese');
        assert.strictEqual(type.assemblyOrder, 3);
        assert.strictEqual(type.maxComponents, 1);
    });

    test('preserves data after an invalid update', () => {
        const type = new PizzaComponentType(validData);

        assert.throws(() => type.update({
            name: 'Cheese',
            assemblyOrder: 3,
            minComponents: 2,
            maxComponents: 1
        }));

        assert.deepStrictEqual(type.toJSON(), expectedJSON);
    });

    test('preserves the code when updating', () => {
        const type = new PizzaComponentType({
            ...validData,
            code: 'TOPPING'
        });

        type.update({
            ...validData,
            name: 'Extra Topping'
        });

        assert.strictEqual(type.code, 'TOPPING');
    });

    // ADR-0024: the identity is a business code chosen by the domain.
    test('a new type is identified by a code obtained from its name, or a given one', () => {
        const { code, ...data } = validData;

        assert.strictEqual(PizzaComponentType.create({ ...data, name: 'Base Dough' }).code, 'BASE_DOUGH');
        assert.strictEqual(PizzaComponentType.create({ ...data, code: 'EXTRA' }).code, 'EXTRA');
        assert.strictEqual(PizzaComponentType.create(data).version, null);
        assert.throws(() => new PizzaComponentType({ ...data, code: 'type-1' }), { name: 'DomainValidationError' });
    });
});
