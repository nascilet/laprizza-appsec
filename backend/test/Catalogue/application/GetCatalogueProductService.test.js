const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const GetCatalogueProductService = require(
    '../../../src/application/catalogue/GetCatalogueProductService'
);
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const Product = require('../../../src/domain/product/Product');
const { makeBeverage } = require('../fixtures');

function setup(product) {
    const productRepository = { findById: mock.fn(async () => product) };
    const assembler = {
        assemble: mock.fn(async value => ({ id: value.id }))
    };

    return {
        assembler,
        service: new GetCatalogueProductService(productRepository, assembler)
    };
}

describe('BCK11 - GetCatalogueProductService', () => {
    test('returns the catalogue entry of a product offered for sale', async () => {
        const { service } = setup(makeBeverage());

        const result = await service.execute('cola');

        assert.deepStrictEqual(result, { id: 'cola' });
    });

    test('rejects a nonexistent product', async () => {
        const { service, assembler } = setup(null);

        await assert.rejects(service.execute('missing'), NotFoundError);
        assert.strictEqual(assembler.assemble.mock.callCount(), 0);
    });

    test('rejects an inactive product', async () => {
        const { service } = setup(makeBeverage({ active: false }));

        await assert.rejects(service.execute('cola'), NotFoundError);
    });

    test('rejects a product that is not sellable', async () => {
        const ingredient = new Product({
            id: 'basil',
            name: 'Basil',
            description: 'Fresh basil',
            categoryCode: 'category-ingredients',
            pizzaComponentTypeCode: 'TOPPING'
        });
        const { service } = setup(ingredient);

        await assert.rejects(service.execute('basil'), NotFoundError);
    });
});