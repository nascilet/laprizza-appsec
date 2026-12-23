
const { test } = require('node:test');
const assert = require('node:assert/strict');

const DeactivateProductService = require(
    '../../../src/application/product/DeactivateProductService'
);
const NotFoundError = require(
    '../../../src/application/errors/NotFoundError'
);

function productState(overrides = {}) {
    return {
        name: 'Mozzarella',
        description: 'Queijo mozzarella',
        categoryCode: 'category-1',
        allergenCodes: ['allergen-1'],
        isSellable: false,
        sellingInformation: null,
        stockInformation: null,
        pizzaComponentTypeCode: 'cheese-type',
        active: true,
        ...overrides
    };
}

const Product = require('../../../src/domain/product/Product');

function existingProduct(overrides = {}) {
    const product = new Product({ id: 'product-1', ...productState(overrides) });
    Object.defineProperty(product, 'version', { value: 7, writable: true });
    return product;
}

function setup(product = existingProduct()) {
    const repository = {
        saved: null,
        updates: 0,
        async findById(id) { return id === 'product-1' ? product : null; },
        async update(value) {
            this.saved = value;
            this.updates++;
            return value;
        }
    };
    return { repository, service: new DeactivateProductService(repository) };
}

test('deactivates an active product', async () => {
    const { repository, service } = setup();

    const result = await service.execute('product-1');

    assert.equal(result.active, false);
    assert.equal(result.id, 'product-1');
    assert.equal(repository.updates, 1);
});

test('preserves product information when deactivating', async () => {
    const { service } = setup();

    const result = await service.execute('product-1');

    assert.equal(result.name, 'Mozzarella');
    assert.equal(result.categoryCode, 'category-1');
    assert.deepEqual(result.allergenCodes, ['allergen-1']);
});

test('does not update an already inactive product', async () => {
    const product = existingProduct({ active: false });
    const { repository, service } = setup(product);

    const result = await service.execute('product-1');

    assert.equal(result, product);
    assert.equal(repository.updates, 0);
});

test('throws NotFoundError for a missing product', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute('missing'),
        NotFoundError
    );
});

test('propagates unexpected update errors', async () => {
    const product = existingProduct();

    const repository = {
        async findById() {
            return product;
        },

        async isUsedInDefaultPizzaConfiguration() {
            return false;
        },

        async update() {
            throw new Error('Database unavailable.');
        }
    };

    const service = new DeactivateProductService(repository);

    await assert.rejects(
        () => service.execute('product-1'),
        /Database unavailable/
    );
});

test('allows deactivation even when the component is referenced by a pizza', async () => {
    const { repository, service } = setup();
    const result = await service.execute('product-1');
    assert.equal(result.active, false);
    assert.equal(repository.updates, 1);
});

test('preserves the original entity and optimistic-lock version', async () => {
    const product = existingProduct();
    const { repository, service } = setup(product);
    const result = await service.execute('product-1');
    assert.strictEqual(result, product);
    assert.strictEqual(repository.saved, product);
    assert.equal(result.version, 7);
});
