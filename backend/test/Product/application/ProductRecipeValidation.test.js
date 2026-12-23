const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ProductReferenceValidator = require(
    '../../../src/application/product/ProductReferenceValidator'
);
const Product = require('../../../src/domain/product/Product');

function product(id, overrides = {}) {
    return new Product({
        id,
        name: id,
        description: id,
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'type-1',
        ...overrides
    });
}

function internal(id, ingredientIds) {
    return product(id, {
        productionMode: 'INTERNAL',
        recipe: {
            items: ingredientIds.map(productId => ({ productId, quantity: 1 }))
        }
    });
}

function validatorWith(products) {
    const byId = new Map(products.map(item => [item.id, item]));

    return new ProductReferenceValidator({
        productCategoryRepository: { findById: async () => ({ code: 'category-1' }) },
        allergenRepository: { findById: async code => ({ code }) },
        pizzaComponentTypeRepository: { findById: async code => ({ code }) },
        productRepository: { findById: async id => byId.get(id) ?? null }
    });
}

describe('ProductReferenceValidator — recipes', () => {
    it('accepts a recipe whose ingredients exist', async () => {
        const validator = validatorWith([product('flour')]);

        assert.equal(await validator.validate(internal('dough', ['flour'])), true);
    });

    it('rejects an unknown ingredient', async () => {
        const validator = validatorWith([]);

        await assert.rejects(
            () => validator.validate(internal('dough', ['flour'])),
            { name: 'ValidationError', message: 'Recipe ingredient does not exist: flour' }
        );
    });

    it('rejects a predefined pizza as an ingredient', async () => {
        const pizza = product('margherita', {
            isSellable: true,
            pizzaComponentTypeCode: null,
            defaultPizzaConfiguration: { components: ['dough'] }
        });

        await assert.rejects(
            () => validatorWith([pizza]).validate(internal('sauce', ['margherita'])),
            /predefined pizza cannot be a recipe ingredient/
        );
    });

    it('rejects an ingredient that is not a pizza component', async () => {
        const cola = product('cola', {
            isSellable: true,
            sellingInformation: { price: 2 },
            pizzaComponentTypeCode: null
        });

        await assert.rejects(
            () => validatorWith([cola]).validate(internal('dough', ['cola'])),
            { name: 'ValidationError', message: 'A recipe ingredient must be a pizza component: cola' }
        );
    });

    it('rejects an indirect cycle between recipes', async () => {
        // dough -> sauce -> dough
        const validator = validatorWith([internal('sauce', ['dough'])]);

        await assert.rejects(
            () => validator.validate(internal('dough', ['sauce'])),
            /creates a cycle/
        );
    });

    it('accepts shared ingredients across nested recipes', async () => {
        // pizza-base -> dough -> flour and pizza-base -> flour
        const validator = validatorWith([
            product('flour'),
            internal('dough', ['flour'])
        ]);

        assert.equal(
            await validator.validate(internal('pizza-base', ['dough', 'flour'])),
            true
        );
    });
});
