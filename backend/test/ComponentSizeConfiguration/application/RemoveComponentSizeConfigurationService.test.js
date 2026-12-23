const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const RemoveComponentSizeConfigurationService = require(
    '../../../src/application/componentSizeConfiguration/RemoveComponentSizeConfigurationService'
);

const SIZE_ID = 'SMALL';
const OTHER_SIZE_ID = 'LARGE';

describe('BCK08 - RemoveComponentSizeConfigurationService', () => {
    let product;
    let repository;
    let service;

    beforeEach(() => {
        product = new Product({
            id: 'product-1',
            name: 'Mozzarella',
            description: 'Mozzarella cheese',
            categoryCode: 'category-1',
            pizzaComponentTypeCode: 'cheese-type',
            componentSizeConfigurations: [{ pizzaSizeCode: SIZE_ID, price: 1.2 }]
        });

        repository = {
            findById: mock.fn(async () => product),
            update: mock.fn(async value => value)
        };

        service = new RemoveComponentSizeConfigurationService(repository);
    });

    test('removes a configuration and persists the product', async () => {
        await service.execute('product-1', SIZE_ID);

        assert.strictEqual(product.componentSizeConfigurations.length, 0);
        assert.strictEqual(repository.update.mock.callCount(), 1);
    });

    test('rejects a pizza size without configuration', async () => {
        await assert.rejects(
            service.execute('product-1', OTHER_SIZE_ID),
            NotFoundError
        );
        assert.strictEqual(repository.update.mock.callCount(), 0);
    });

    test('rejects a nonexistent product', async () => {
        repository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(service.execute('missing', SIZE_ID), NotFoundError);
        assert.strictEqual(repository.update.mock.callCount(), 0);
    });
});