
const test = require('node:test');
const assert = require('node:assert/strict');

const GetProductStockService = require('../../../src/application/stock/GetProductStockService');
const ValidationError = require('../../../src/application/errors/ValidationError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');

function createProduct(stockUnits = 12) {
    return {
        id: 'PROD-001',
        name: 'Mozzarella',
        measurementUnit: 'G',
        stockInformation: stockUnits === null
            ? null
            : {
                stockUnits: {
                    value: stockUnits
                }
            }
    };
}

test('BCK09 - GetProductStockService', async (t) => {
    await t.test('returns stock information for an existing product', async () => {
        const repository = {
            async findById() {
                return createProduct(12);
            }
        };

        const service = new GetProductStockService(repository);

        const result = await service.execute('PROD-001');

        assert.deepEqual(result, {
            productId: 'PROD-001',
            productName: 'Mozzarella',
            stockUnits: 12,
            measurementUnit: 'G'
        });
    });

    await t.test('accepts products with zero stock', async () => {
        const repository = {
            async findById() {
                return createProduct(0);
            }
        };

        const service = new GetProductStockService(repository);

        const result = await service.execute('PROD-001');

        assert.equal(result.stockUnits, 0);
    });

    await t.test('trims the product identifier', async () => {
        let receivedId;

        const repository = {
            async findById(productId) {
                receivedId = productId;
                return createProduct();
            }
        };

        const service = new GetProductStockService(repository);

        await service.execute('  PROD-001  ');

        assert.equal(receivedId, 'PROD-001');
    });

    await t.test('rejects invalid product identifiers', async () => {
        let calls = 0;

        const repository = {
            async findById() {
                calls++;
                return createProduct();
            }
        };

        const service = new GetProductStockService(repository);

        for (const productId of ['', '   ', null, undefined, 123]) {
            await assert.rejects(
                () => service.execute(productId),
                ValidationError
            );
        }

        assert.equal(calls, 0);
    });

    await t.test('rejects nonexistent products', async () => {
        const repository = {
            async findById() {
                return null;
            }
        };

        const service = new GetProductStockService(repository);

        await assert.rejects(
            () => service.execute('UNKNOWN'),
            NotFoundError
        );
    });

    await t.test('rejects products without stock control', async () => {
        const repository = {
            async findById() {
                return createProduct(null);
            }
        };

        const service = new GetProductStockService(repository);

        await assert.rejects(
            () => service.execute('PROD-001'),
            ValidationError
        );
    });

    await t.test('propagates repository errors', async () => {
        const repository = {
            async findById() {
                throw new Error('Database unavailable');
            }
        };

        const service = new GetProductStockService(repository);

        await assert.rejects(
            () => service.execute('PROD-001'),
            /Database unavailable/
        );
    });
});
