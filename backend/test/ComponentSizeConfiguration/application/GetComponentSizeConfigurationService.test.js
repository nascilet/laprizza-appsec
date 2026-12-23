const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const GetComponentSizeConfigurationService = require(
    '../../../src/application/componentSizeConfiguration/GetComponentSizeConfigurationService'
);

const SIZE_ID = 'SMALL';
const OTHER_SIZE_ID = 'LARGE';

function repositoryWithComponent() {
    const product = new Product({
        id: 'product-1',
        name: 'Mozzarella',
        description: 'Mozzarella cheese',
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'cheese-type',
        componentSizeConfigurations: [{ pizzaSizeCode: SIZE_ID, price: 1.2 }]
    });

    return { findById: mock.fn(async () => product) };
}

describe('BCK08 - GetComponentSizeConfigurationService', () => {
    test('returns the configuration for a pizza size', async () => {
        const result = await new GetComponentSizeConfigurationService(
            repositoryWithComponent()
        ).execute('product-1', SIZE_ID);

        assert.strictEqual(result.price, 1.2);
    });

    test('rejects a pizza size without configuration', async () => {
        await assert.rejects(
            new GetComponentSizeConfigurationService(
                repositoryWithComponent()
            ).execute('product-1', OTHER_SIZE_ID),
            NotFoundError
        );
    });

    test('rejects a nonexistent product', async () => {
        const repository = { findById: mock.fn(async () => null) };

        await assert.rejects(
            new GetComponentSizeConfigurationService(repository)
                .execute('missing', SIZE_ID),
            NotFoundError
        );
    });
});