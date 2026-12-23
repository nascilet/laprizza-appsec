const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const ListCatalogueProductsService = require(
    '../../../src/application/catalogue/ListCatalogueProductsService'
);
const { makeBeverage } = require('../fixtures');

describe('BCK11 - ListCatalogueProductsService', () => {
    test('searches only active sellable products with the given filters', async () => {
        const productRepository = { search: mock.fn(async () => []) };
        const assembler = { assembleAll: mock.fn(async () => []) };

        await new ListCatalogueProductsService(productRepository, assembler)
            .execute({ name: 'Cola', categoryCode: 'category-beverages', limit: '10', skip: '0' });

        assert.deepStrictEqual(productRepository.search.mock.calls[0].arguments, [{
            isSellable: true,
            active: true,
            name: 'Cola',
            categoryCode: 'category-beverages',
            limit: '10',
            skip: '0'
        }]);
    });

    test('assembles the catalogue entries of all the products at once', async () => {
        const products = [makeBeverage(), makeBeverage({ id: 'water', name: 'Water' })];
        const productRepository = { search: mock.fn(async () => products) };
        const assembler = {
            assembleAll: mock.fn(async list => list.map(product => ({ id: product.id })))
        };

        const result = await new ListCatalogueProductsService(productRepository, assembler)
            .execute();

        assert.deepStrictEqual(result, [{ id: 'cola' }, { id: 'water' }]);
        assert.strictEqual(assembler.assembleAll.mock.callCount(), 1);
    });

    test('returns an empty list when no product is offered for sale', async () => {
        const productRepository = { search: mock.fn(async () => []) };
        const assembler = { assembleAll: mock.fn(async () => []) };

        const result = await new ListCatalogueProductsService(productRepository, assembler)
            .execute();

        assert.deepStrictEqual(result, []);
    });
});