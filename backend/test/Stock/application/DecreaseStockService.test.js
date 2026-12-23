
const test = require('node:test');
const assert = require('node:assert/strict');

const DecreaseStockService = require('../../../src/application/stock/DecreaseStockService');
const ValidationError = require('../../../src/application/errors/ValidationError');

function createRepository() {
    return {
        calls: [],

        async adjustStock(productId, delta) {
            this.calls.push({ productId, delta });

            return {
                id: productId,
                name: 'Tomato Sauce',
                measurementUnit: 'G',
                stockInformation: {
                    stockUnits: {
                        value: 7
                    }
                }
            };
        }
    };
}

test('BCK09 - DecreaseStockService', async (t) => {
    await t.test('decreases stock successfully', async () => {
        const repository = createRepository();
        const service = new DecreaseStockService(repository);

        const result = await service.execute('PROD-002', 3);

        assert.deepEqual(result, {
            productId: 'PROD-002',
            productName: 'Tomato Sauce',
            stockUnits: 7,
            measurementUnit: 'G'
        });

        assert.deepEqual(repository.calls, [
            { productId: 'PROD-002', delta: -3 }
        ]);
    });

    await t.test('trims the product identifier', async () => {
        const repository = createRepository();
        const service = new DecreaseStockService(repository);

        await service.execute('  PROD-002  ', 3);

        assert.deepEqual(repository.calls, [
            { productId: 'PROD-002', delta: -3 }
        ]);
    });

    await t.test('rejects invalid product identifiers', async () => {
        const repository = createRepository();
        const service = new DecreaseStockService(repository);

        for (const productId of ['', '   ', null, undefined, 123]) {
            await assert.rejects(
                () => service.execute(productId, 3),
                ValidationError
            );
        }

        assert.equal(repository.calls.length, 0);
    });

    await t.test('rejects invalid decrease quantities', async () => {
        const repository = createRepository();
        const service = new DecreaseStockService(repository);

        const invalidQuantities = [
            0, -1, 1.5, NaN, Infinity,
            '3', null, undefined,
            Number.MAX_SAFE_INTEGER + 1
        ];

        for (const quantity of invalidQuantities) {
            await assert.rejects(
                () => service.execute('PROD-002', quantity),
                ValidationError
            );
        }

        assert.equal(repository.calls.length, 0);
    });

    await t.test('propagates insufficient stock errors', async () => {
        const repository = {
            async adjustStock() {
                throw new ValidationError('Insufficient stock units.');
            }
        };

        const service = new DecreaseStockService(repository);

        await assert.rejects(
            () => service.execute('PROD-002', 20),
            ValidationError
        );
    });

    await t.test('propagates repository errors', async () => {
        const repository = {
            async adjustStock() {
                throw new Error('Database unavailable');
            }
        };

        const service = new DecreaseStockService(repository);

        await assert.rejects(
            () => service.execute('PROD-002', 3),
            /Database unavailable/
        );
    });

    await t.test('uses a negative delta for atomic stock adjustment', async () => {
        const repository = createRepository();
        const service = new DecreaseStockService(repository);

        await service.execute('PROD-002', 4);

        assert.equal(repository.calls.length, 1);
        assert.equal(repository.calls[0].delta, -4);
    });
});
