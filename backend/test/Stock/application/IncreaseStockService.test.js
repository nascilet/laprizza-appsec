
const test = require('node:test');
const assert = require('node:assert/strict');

const IncreaseStockService = require('../../../src/application/stock/IncreaseStockService');
const ValidationError = require('../../../src/application/errors/ValidationError');

function createRepository() {
    return {
        calls: [],

        async adjustStock(productId, delta) {
            this.calls.push({ productId, delta });

            return {
                id: productId,
                name: 'Mozzarella',
                measurementUnit: 'G',
                stockInformation: {
                    stockUnits: {
                        value: 15
                    }
                }
            };
        }
    };
}

test('BCK09 - IncreaseStockService', async (t) => {
    await t.test('increases stock successfully', async () => {
        const repository = createRepository();
        const service = new IncreaseStockService(repository);

        const result = await service.execute('PROD-001', 5);

        assert.deepEqual(result, {
            productId: 'PROD-001',
            productName: 'Mozzarella',
            stockUnits: 15,
            measurementUnit: 'G'
        });

        assert.deepEqual(repository.calls, [
            { productId: 'PROD-001', delta: 5 }
        ]);
    });

    await t.test('trims the product identifier', async () => {
        const repository = createRepository();
        const service = new IncreaseStockService(repository);

        await service.execute('  PROD-001  ', 5);

        assert.deepEqual(repository.calls, [
            { productId: 'PROD-001', delta: 5 }
        ]);
    });

    await t.test('rejects invalid product identifiers', async () => {
        const repository = createRepository();
        const service = new IncreaseStockService(repository);

        for (const productId of ['', '   ', null, undefined, 123]) {
            await assert.rejects(
                () => service.execute(productId, 5),
                ValidationError
            );
        }

        assert.equal(repository.calls.length, 0);
    });

    await t.test('rejects invalid increase quantities', async () => {
        const repository = createRepository();
        const service = new IncreaseStockService(repository);

        const invalidQuantities = [
            0, -1, 1.5, NaN, Infinity,
            '5', null, undefined,
            Number.MAX_SAFE_INTEGER + 1
        ];

        for (const quantity of invalidQuantities) {
            await assert.rejects(
                () => service.execute('PROD-001', quantity),
                ValidationError
            );
        }

        assert.equal(repository.calls.length, 0);
    });

    await t.test('propagates repository errors', async () => {
        const repository = {
            async adjustStock() {
                throw new Error('Database unavailable');
            }
        };

        const service = new IncreaseStockService(repository);

        await assert.rejects(
            () => service.execute('PROD-001', 5),
            /Database unavailable/
        );
    });

    await t.test('uses the atomic stock adjustment operation', async () => {
        const repository = createRepository();
        const service = new IncreaseStockService(repository);

        await service.execute('PROD-001', 3);

        assert.equal(repository.calls.length, 1);
        assert.equal(repository.calls[0].delta, 3);
    });
});
