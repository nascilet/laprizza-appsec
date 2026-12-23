const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

function product(overrides = {}) {
    return new Product({
        id: 'product-1',
        name: 'Mozzarella',
        description: 'Fresh cheese',
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'cheese',
        ...overrides
    });
}

describe('Product measurement unit', () => {
    test('counts stock in units when no measure is given', () => {
        assert.equal(product().measurementUnit, 'UNIT');
        assert.equal(product().toJSON().measurementUnit, 'UNIT');
    });

    test('keeps the chosen measure and lets it change', () => {
        const mozzarella = product({ measurementUnit: 'G' });

        assert.equal(mozzarella.measurementUnit, 'G');

        mozzarella.update({ measurementUnit: 'ML' });

        assert.equal(mozzarella.measurementUnit, 'ML');
    });

    test('rejects a measure outside the fixed list', () => {
        assert.throws(() => product({ measurementUnit: 'OZ' }), DomainValidationError);
        // Kilograms and litres are not offered: grams and millilitres avoid fractions.
        assert.throws(() => product({ measurementUnit: 'KG' }), DomainValidationError);
        assert.throws(() => product({ measurementUnit: 'L' }), DomainValidationError);
    });

    test('gives a predefined pizza no measure, since it has no stock of its own', () => {
        const pizza = product({
            pizzaComponentTypeCode: null,
            isSellable: true,
            defaultPizzaConfiguration: { components: ['dough-1'] }
        });

        assert.equal(pizza.measurementUnit, null);
        assert.throws(() => pizza.update({ measurementUnit: 'G' }), DomainValidationError);
    });
});
