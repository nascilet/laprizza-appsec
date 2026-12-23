const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const DomainValidationError = require(
    '../../../src/domain/errors/DomainValidationError'
);

const SMALL = 'SMALL';
const MEDIUM = 'MEDIUM';

function component(overrides = {}) {
    return new Product({
        id: 'product-1',
        name: 'Mozzarella',
        description: 'Mozzarella cheese',
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'cheese-type',
        ...overrides
    });
}

describe('BCK08 - Product component size configurations', () => {
    test('configures a size for a component without stock control', () => {
        const product = component();

        const { configuration, created } = product.configureComponentSize({
            pizzaSizeCode: SMALL,
            price: 0.8
        });

        assert.strictEqual(created, true);
        assert.deepStrictEqual(configuration.toJSON(), {
            pizzaSizeCode: SMALL,
            price: 0.8,
            stockUnitsConsumed: null
        });
        assert.strictEqual(product.componentSizeConfigurations.length, 1);
    });

    test('requires stock units for stock-controlled components', () => {
        const product = component({ stockInformation: { stockUnits: 100 } });

        assert.throws(
            () => product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 }),
            DomainValidationError
        );

        const { configuration } = product.configureComponentSize({
            pizzaSizeCode: SMALL,
            price: 0.8,
            stockUnitsConsumed: 1
        });

        assert.strictEqual(configuration.toJSON().stockUnitsConsumed, 1);
    });

    test('rejects stock units for products without stock control', () => {
        const product = component();

        assert.throws(
            () => product.configureComponentSize({
                pizzaSizeCode: SMALL,
                price: 0.8,
                stockUnitsConsumed: 1
            }),
            DomainValidationError
        );
    });


    test('rejects configurations for products that are not pizza components', () => {
        const product = component({
            pizzaComponentTypeCode: null,
            isSellable: true,
            sellingInformation: { price: 2.5 }
        });

        assert.strictEqual(product.pizzaComponentTypeCode, null);
        assert.strictEqual(product.isSellable, true);

        assert.throws(
            () => product.configureComponentSize({
                pizzaSizeCode: SMALL,
                price: 0.8
            }),
            DomainValidationError
        );

        assert.strictEqual(
            product.componentSizeConfigurations.length,
            0
        );
    });


    test('keeps at most one configuration per pizza size', () => {
        const product = component();

        product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 });
        const { configuration, created } = product.configureComponentSize({
            pizzaSizeCode: SMALL,
            price: 1
        });

        assert.strictEqual(created, false);
        assert.strictEqual(configuration.price, 1);
        assert.strictEqual(product.componentSizeConfigurations.length, 1);
    });

    test('supports configurations for several pizza sizes', () => {
        const product = component();

        product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 });
        product.configureComponentSize({ pizzaSizeCode: MEDIUM, price: 1.2 });

        assert.deepStrictEqual(
            product.componentSizeConfigurations.map(c => c.pizzaSizeCode),
            [SMALL, MEDIUM]
        );
    });

    test('does not change the configurations when the price is invalid', () => {
        const product = component();

        assert.throws(
            () => product.configureComponentSize({ pizzaSizeCode: SMALL, price: -1 }),
            DomainValidationError
        );
        assert.strictEqual(product.componentSizeConfigurations.length, 0);
    });

    test('finds and removes a configuration', () => {
        const product = component();
        product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 });

        assert.ok(product.findComponentSizeConfiguration(SMALL));
        assert.strictEqual(product.removeComponentSizeConfiguration(SMALL), true);
        assert.strictEqual(product.findComponentSizeConfiguration(SMALL), null);
    });

    test('returns false when removing a missing configuration', () => {
        assert.strictEqual(component().removeComponentSizeConfiguration(SMALL), false);
    });

    test('prevents removing the pizza component designation while configured', () => {
        const product = component();
        product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 });

        assert.throws(
            () => product.update({ pizzaComponentTypeCode: null }),
            DomainValidationError
        );
        assert.strictEqual(product.pizzaComponentTypeCode, 'cheese-type');
    });

    test('prevents enabling stock control without stock units in every configuration', () => {
        const product = component();
        product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 });

        assert.throws(
            () => product.update({ stockInformation: { stockUnits: 50 } }),
            DomainValidationError
        );
        assert.strictEqual(product.stockInformation, null);
    });

    test('clears stock units when stock control is disabled', () => {
        const product = component({ stockInformation: { stockUnits: 100 } });
        product.configureComponentSize({
            pizzaSizeCode: SMALL,
            price: 0.8,
            stockUnitsConsumed: 2
        });

        product.update({ stockInformation: null });

        assert.strictEqual(
            product.findComponentSizeConfiguration(SMALL).stockUnitsConsumed,
            null
        );
    });

    test('preserves configurations when rebuilt from its JSON state', () => {
        const product = component({ stockInformation: { stockUnits: 100 } });
        product.configureComponentSize({
            pizzaSizeCode: SMALL,
            price: 0.8,
            stockUnitsConsumed: 1
        });

        const copy = new Product(product.toJSON());

        assert.deepStrictEqual(
            copy.toJSON().componentSizeConfigurations,
            [{ pizzaSizeCode: SMALL, price: 0.8, stockUnitsConsumed: 1 }]
        );
    });

    test('rejects duplicated pizza sizes when restored', () => {
        assert.throws(
            () => component({
                componentSizeConfigurations: [
                    { pizzaSizeCode: SMALL, price: 0.8 },
                    { pizzaSizeCode: SMALL, price: 1 }
                ]
            }),
            DomainValidationError
        );
    });

    test('returns a copy of the configurations', () => {
        const product = component();
        product.configureComponentSize({ pizzaSizeCode: SMALL, price: 0.8 });

        product.componentSizeConfigurations.pop();

        assert.strictEqual(product.componentSizeConfigurations.length, 1);
    });
});