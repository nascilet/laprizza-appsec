const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const DomainValidationError = require(
    '../../../src/domain/errors/DomainValidationError'
);
const ConfigureComponentSizeService = require(
    '../../../src/application/componentSizeConfiguration/ConfigureComponentSizeService'
);

const PRODUCT_ID = 'product-1';
const SIZE_ID = 'SMALL';

function makeComponent(overrides = {}) {
    return new Product({
        id: PRODUCT_ID,
        name: 'Mozzarella',
        description: 'Mozzarella cheese',
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'cheese-type',
        ...overrides
    });
}

describe('BCK08 - ConfigureComponentSizeService', () => {
    let product;
    let productRepository;
    let pizzaSizeRepository;
    let service;

    beforeEach(() => {
        product = makeComponent();

        productRepository = {
            findById: mock.fn(async () => product),
            update: mock.fn(async value => value)
        };

        pizzaSizeRepository = {
            findById: mock.fn(async () => new PizzaSize({ code: SIZE_ID, name: 'Medium' }))
        };

        service = new ConfigureComponentSizeService(
            productRepository,
            pizzaSizeRepository
        );
    });

    test('creates a configuration and persists the product', async () => {
        const result = await service.execute(PRODUCT_ID, SIZE_ID, { price: 1.2 });

        assert.strictEqual(result.created, true);
        assert.strictEqual(result.configuration.price, 1.2);
        assert.strictEqual(productRepository.update.mock.callCount(), 1);
    });

    test('replaces an existing configuration for the same size', async () => {
        await service.execute(PRODUCT_ID, SIZE_ID, { price: 1.2 });
        const result = await service.execute(PRODUCT_ID, SIZE_ID, { price: 1.5 });

        assert.strictEqual(result.created, false);
        assert.strictEqual(product.componentSizeConfigurations.length, 1);
        assert.strictEqual(product.componentSizeConfigurations[0].price, 1.5);
    });

    test('stores stock units for stock-controlled components', async () => {
        product = makeComponent({ stockInformation: { stockUnits: 100 } });

        const result = await service.execute(PRODUCT_ID, SIZE_ID, {
            price: 1.2,
            stockUnitsConsumed: 2
        });

        assert.strictEqual(result.configuration.toJSON().stockUnitsConsumed, 2);
    });

    test('rejects a nonexistent product', async () => {
        productRepository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute('missing', SIZE_ID, { price: 1 }),
            NotFoundError
        );
        assert.strictEqual(productRepository.update.mock.callCount(), 0);
    });

    test('rejects a nonexistent pizza size', async () => {
        pizzaSizeRepository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute(PRODUCT_ID, SIZE_ID, { price: 1 }),
            NotFoundError
        );
        assert.strictEqual(productRepository.update.mock.callCount(), 0);
    });

    test('rejects products that are not pizza components', async () => {
        product = makeComponent({
            pizzaComponentTypeCode: null,
            isSellable: true,
            sellingInformation: { price: 2.5 }
        });

        await assert.rejects(
            service.execute(PRODUCT_ID, SIZE_ID, { price: 1 }),
            DomainValidationError
        );

        assert.strictEqual(productRepository.update.mock.callCount(), 0);
    });

    test('rejects an invalid price without persisting', async () => {
        await assert.rejects(
            service.execute(PRODUCT_ID, SIZE_ID, { price: -1 }),
            DomainValidationError
        );
        assert.strictEqual(productRepository.update.mock.callCount(), 0);
    });
});