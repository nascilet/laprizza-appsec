const { test } = require('node:test');
const assert = require('node:assert/strict');

const GetProductByIdService = require('../../../src/application/product/GetProductByIdService');
const ValidationError = require('../../../src/application/errors/ValidationError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');

test('returns an existing product', async () => {
    const product = {
        id: 'product-1',
        name: 'Mozzarella'
    };

    const repository = {
        async findById(id) {
            return id === product.id ? product : null;
        }
    };

    const service = new GetProductByIdService(repository);
    const result = await service.execute('product-1');

    assert.equal(result, product);
});

test('throws NotFoundError when product does not exist', async () => {
    const repository = {
        async findById() {
            return null;
        }
    };

    const service = new GetProductByIdService(repository);

    await assert.rejects(
        () => service.execute('missing'),
        NotFoundError
    );
});

test('throws ValidationError for invalid identifiers', async () => {
    const repository = {
        async findById() {
            throw new Error('Repository should not be called.');
        }
    };

    const service = new GetProductByIdService(repository);

    for (const id of [undefined, null, '', '   ', 42]) {
        await assert.rejects(
            () => service.execute(id),
            ValidationError
        );
    }
});

test('propagates unexpected repository errors', async () => {
    const repository = {
        async findById() {
            throw new Error('Database unavailable.');
        }
    };

    const service = new GetProductByIdService(repository);

    await assert.rejects(
        () => service.execute('product-1'),
        /Database unavailable/
    );
});
