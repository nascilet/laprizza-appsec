const { test } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const Recipe = require('../../../src/domain/product/Recipe');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

function productData(overrides = {}) {
    return {
        id: 'dough',
        name: 'Dough',
        description: 'Pizza dough',
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'base-type',
        ...overrides
    };
}

const flourRecipe = { items: [{ productId: 'flour', quantity: 100 }] };

test('a product has no production mode or recipe by default', () => {
    const product = new Product(productData());

    assert.equal(product.productionMode, null);
    assert.equal(product.recipe, null);
});

test('an internally produced product can have a recipe', () => {
    const product = new Product(productData({
        productionMode: 'INTERNAL',
        recipe: flourRecipe
    }));

    assert.equal(product.productionMode, 'INTERNAL');
    assert.deepEqual(product.recipe, flourRecipe);
    assert.deepEqual(product.toJSON().recipe, flourRecipe);
});

test('an internally produced product may still lack its recipe', () => {
    const product = new Product(productData({ productionMode: 'INTERNAL' }));

    assert.equal(product.recipe, null);
});

test('a purchased product cannot have a recipe', () => {
    assert.throws(
        () => new Product(productData({
            productionMode: 'PURCHASED',
            recipe: flourRecipe
        })),
        DomainValidationError
    );
});

test('a recipe requires an internal production mode', () => {
    assert.throws(
        () => new Product(productData({ recipe: flourRecipe })),
        /Only internally produced products can have a recipe/
    );
});

test('only a pizza component can have a recipe', () => {
    assert.throws(
        () => new Product(productData({
            pizzaComponentTypeCode: null,
            isSellable: true,
            sellingInformation: { price: 3.5 },
            productionMode: 'INTERNAL',
            recipe: flourRecipe
        })),
        /Only pizza components can have a recipe/
    );
});

test('a component with a recipe cannot stop being a pizza component', () => {
    const product = new Product(productData({
        isSellable: true,
        sellingInformation: { price: 3.5 },
        productionMode: 'INTERNAL',
        recipe: flourRecipe
    }));

    assert.throws(
        () => product.update({ pizzaComponentTypeCode: null }),
        /Only pizza components can have a recipe/
    );

    assert.equal(product.pizzaComponentTypeCode, 'base-type');
});

test('rejects an unknown production mode', () => {
    assert.throws(
        () => new Product(productData({ productionMode: 'BAKED' })),
        /Production mode must be one of/
    );
});

test('a product cannot be an ingredient of its own recipe', () => {
    assert.throws(
        () => new Product(productData({
            productionMode: 'INTERNAL',
            recipe: { items: [{ productId: 'dough', quantity: 1 }] }
        })),
        /own recipe/
    );
});

test('a predefined pizza cannot have a production mode or a recipe', () => {
    assert.throws(
        () => new Product(productData({
            id: 'margherita',
            isSellable: true,
            pizzaComponentTypeCode: null,
            defaultPizzaConfiguration: { components: ['dough'] },
            productionMode: 'INTERNAL'
        })),
        /predefined pizza cannot have a production mode/
    );
});

test('changing to purchased while keeping the recipe is rejected and leaves the product unchanged', () => {
    const product = new Product(productData({
        productionMode: 'INTERNAL',
        recipe: flourRecipe
    }));

    assert.throws(
        () => product.update({ productionMode: 'PURCHASED' }),
        DomainValidationError
    );

    assert.equal(product.productionMode, 'INTERNAL');
});

test('removing the recipe allows the product to become purchased', () => {
    const product = new Product(productData({
        productionMode: 'INTERNAL',
        recipe: flourRecipe
    }));

    product.update({ productionMode: 'PURCHASED', recipe: null });

    assert.equal(product.productionMode, 'PURCHASED');
    assert.equal(product.recipe, null);
});

test('a recipe requires at least one item', () => {
    assert.throws(() => new Recipe({ items: [] }), /at least one item/);
});

test('a recipe rejects repeated ingredients', () => {
    assert.throws(
        () => new Recipe({
            items: [
                { productId: 'flour', quantity: 1 },
                { productId: 'flour', quantity: 2 }
            ]
        }),
        /more than once/
    );
});

for (const quantity of [0, -1, 1.5, '2', null]) {
    test(`a recipe item rejects quantity ${JSON.stringify(quantity)}`, () => {
        assert.throws(
            () => new Recipe({ items: [{ productId: 'flour', quantity }] }),
            /positive safe integer/
        );
    });
}

test('a stock-controlled sellable product keeps the stock units consumed per sale', () => {
    const product = new Product(productData({
        id: 'water',
        pizzaComponentTypeCode: null,
        isSellable: true,
        sellingInformation: { price: 1, stockUnitsConsumed: 1 },
        stockInformation: { stockUnits: 10 }
    }));

    assert.deepEqual(product.toJSON().sellingInformation, {
        price: 1,
        stockUnitsConsumed: 1
    });
});

test('the stock units consumed per sale may be left undefined', () => {
    const product = new Product(productData({
        id: 'water',
        pizzaComponentTypeCode: null,
        isSellable: true,
        sellingInformation: { price: 1 },
        stockInformation: { stockUnits: 10 }
    }));

    assert.equal(product.toJSON().sellingInformation.stockUnitsConsumed, null);
});

test('disabling stock control drops the stock units consumed per sale', () => {
    const product = new Product(productData({
        id: 'water',
        pizzaComponentTypeCode: null,
        isSellable: true,
        sellingInformation: { price: 1, stockUnitsConsumed: 1 },
        stockInformation: { stockUnits: 10 }
    }));

    product.update({ stockInformation: null });

    assert.deepEqual(product.toJSON().sellingInformation, {
        price: 1,
        stockUnitsConsumed: null
    });
});
