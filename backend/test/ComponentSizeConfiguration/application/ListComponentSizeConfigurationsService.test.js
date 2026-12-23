const { describe, test, mock } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ListComponentSizeConfigurationsService = require(
    '../../../src/application/componentSizeConfiguration/ListComponentSizeConfigurationsService'
);

const SIZE_ID = 'SMALL';

describe('BCK08 - ListComponentSizeConfigurationsService', () => {
    test('lists the configurations of a pizza component', async () => {
        const product = new Product({
            id: 'product-1',
            name: 'Mozzarella',
            description: 'Mozzarella cheese',
            categoryCode: 'category-1',
            pizzaComponentTypeCode: 'cheese-type',
            componentSizeConfigurations: [{ pizzaSizeCode: SIZE_ID, price: 1.2 }]
        });
        const repository = { findById: mock.fn(async () => product) };

        const result = await new ListComponentSizeConfigurationsService(repository)
            .execute('product-1');

        assert.deepStrictEqual(
            result.map(configuration => configuration.toJSON()),
            [{ pizzaSizeCode: SIZE_ID, price: 1.2, stockUnitsConsumed: null }]
        );
    });

    test('rejects a nonexistent product', async () => {
        const repository = { findById: mock.fn(async () => null) };

        await assert.rejects(
            new ListComponentSizeConfigurationsService(repository).execute('missing'),
            NotFoundError
        );
    });
});