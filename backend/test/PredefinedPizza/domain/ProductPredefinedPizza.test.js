
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');

function makePredefinedPizza(overrides = {}) {
    return new Product({
        id: 'pizza-1',
        name: 'Margherita',
        description: 'Tomato, mozzarella and basil',
        categoryCode: 'category-1',
        isSellable: true,
        defaultPizzaConfiguration: {
            components: ['dough-1', 'cheese-1']
        },
        ...overrides
    });
}

function makeRegularProduct() {
    return new Product({
        id: 'product-1',
        name: 'Mozzarella',
        description: 'Mozzarella cheese',
        categoryCode: 'category-1',
        isSellable: false,
        pizzaComponentTypeCode: 'cheese-type'
    });
}

describe('BCK10 - Product as Predefined Pizza', () => {

    test('represents a predefined pizza as a sellable product without a fixed price', () => {
        const pizza = makePredefinedPizza();

        assert.strictEqual(pizza.isPredefinedPizza, true);
        assert.strictEqual(pizza.isSellable, true);
        assert.strictEqual(pizza.sellingInformation, null);

        assert.deepStrictEqual(
            pizza.defaultPizzaConfiguration,
            {
                components: ['dough-1', 'cheese-1']
            }
        );
    });

    test('a regular product is not a predefined pizza', () => {
        const product = makeRegularProduct();

        assert.strictEqual(product.isPredefinedPizza, false);
        assert.strictEqual(product.defaultPizzaConfiguration, null);
    });

    test('rejects duplicated components in the default configuration', () => {
        assert.throws(
            () => makePredefinedPizza({
                defaultPizzaConfiguration: {
                    components: ['dough-1', 'dough-1']
                }
            }),
            {
                name: 'DomainValidationError'
            }
        );
    });

    test('replaces the default configuration', () => {
        const pizza = makePredefinedPizza();

        pizza.defineDefaultPizzaConfiguration({
            components: ['dough-2']
        });

        assert.deepStrictEqual(
            pizza.defaultPizzaConfiguration,
            {
                components: ['dough-2']
            }
        );
    });

    test('keeps the previous configuration when the new one is invalid', () => {
        const pizza = makePredefinedPizza();

        assert.throws(
            () => pizza.defineDefaultPizzaConfiguration({
                components: ['dough-2', 'dough-2']
            })
        );

        assert.deepStrictEqual(
            pizza.defaultPizzaConfiguration,
            {
                components: ['dough-1', 'cheese-1']
            }
        );
    });

    test('rejects a default configuration for a product that is not a predefined pizza', () => {
        const product = makeRegularProduct();

        assert.throws(
            () => product.defineDefaultPizzaConfiguration({
                components: []
            }),
            {
                name: 'DomainValidationError',
                message:
                    'Only predefined pizzas have a default pizza configuration.'
            }
        );
    });

    test('does not expose the internal configuration for modification', () => {
        const pizza = makePredefinedPizza();

        pizza.defaultPizzaConfiguration.components.push(
            'topping-1'
        );

        assert.deepStrictEqual(
            pizza.defaultPizzaConfiguration,
            {
                components: ['dough-1', 'cheese-1']
            }
        );
    });

    test('rejects null when replacing a predefined pizza configuration', () => {
        const pizza = makePredefinedPizza();

        assert.throws(
            () => pizza.defineDefaultPizzaConfiguration(null),
            {
                name: 'DomainValidationError',
                message:
                    'Default pizza configuration is required.'
            }
        );

        assert.deepStrictEqual(
            pizza.defaultPizzaConfiguration,
            {
                components: ['dough-1', 'cheese-1']
            }
        );
    });

    test('includes default configuration in JSON serialization', () => {
        const pizza = makePredefinedPizza();

        assert.deepStrictEqual(
            pizza.toJSON().defaultPizzaConfiguration,
            {
                components: ['dough-1', 'cheese-1']
            }
        );
    });

});
