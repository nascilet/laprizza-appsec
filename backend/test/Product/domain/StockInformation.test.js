
const test = require('node:test');
const assert = require('node:assert/strict');

const StockInformation = require('../../../src/domain/product/StockInformation');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

test('BCK09 - StockInformation', async (t) => {
    await t.test('creates stock information with valid units', () => {
        const stock = new StockInformation({ stockUnits: 10 });

        assert.equal(stock.stockUnits.value, 10);
    });

    await t.test('accepts zero stock units', () => {
        const stock = new StockInformation({ stockUnits: 0 });

        assert.equal(stock.stockUnits.value, 0);
    });

    await t.test('increases stock by a positive quantity', () => {
        const stock = new StockInformation({ stockUnits: 10 });

        const updated = stock.increase(5);

        assert.equal(updated.stockUnits.value, 15);
    });

    await t.test('decreases stock by a positive quantity', () => {
        const stock = new StockInformation({ stockUnits: 10 });

        const updated = stock.decrease(4);

        assert.equal(updated.stockUnits.value, 6);
    });

    await t.test('allows decreasing stock to zero', () => {
        const stock = new StockInformation({ stockUnits: 5 });

        const updated = stock.decrease(5);

        assert.equal(updated.stockUnits.value, 0);
    });

    await t.test('rejects decreasing more than available stock', () => {
        const stock = new StockInformation({ stockUnits: 5 });

        assert.throws(
            () => stock.decrease(6),
            DomainValidationError
        );
    });

    await t.test('rejects invalid adjustment quantities', () => {
        const invalidQuantities = [
            0, -1, 1.5, NaN, Infinity,
            '5', null, undefined,
            Number.MAX_SAFE_INTEGER + 1
        ];

        for (const quantity of invalidQuantities) {
            const stock = new StockInformation({ stockUnits: 10 });

            assert.throws(
                () => stock.increase(quantity),
                DomainValidationError
            );

            assert.throws(
                () => stock.decrease(quantity),
                DomainValidationError
            );
        }
    });

    await t.test('rejects increases exceeding the maximum safe integer', () => {
        const stock = new StockInformation({
            stockUnits: Number.MAX_SAFE_INTEGER
        });

        assert.throws(
            () => stock.increase(1),
            DomainValidationError
        );
    });

    await t.test('accepts an increase reaching the maximum safe integer', () => {
        const stock = new StockInformation({
            stockUnits: Number.MAX_SAFE_INTEGER - 1
        });

        const updated = stock.increase(1);

        assert.equal(
            updated.stockUnits.value,
            Number.MAX_SAFE_INTEGER
        );
    });

    await t.test('does not mutate the original stock information', () => {
        const stock = new StockInformation({ stockUnits: 10 });

        const increased = stock.increase(5);
        const decreased = stock.decrease(3);

        assert.equal(stock.stockUnits.value, 10);
        assert.equal(increased.stockUnits.value, 15);
        assert.equal(decreased.stockUnits.value, 7);
        assert.notStrictEqual(increased, stock);
        assert.notStrictEqual(decreased, stock);
    });

    await t.test('preserves stock after an invalid adjustment', () => {
        const stock = new StockInformation({ stockUnits: 10 });

        assert.throws(
            () => stock.decrease(11),
            DomainValidationError
        );

        assert.equal(stock.stockUnits.value, 10);
    });

    await t.test('serializes stock information to JSON', () => {
        const stock = new StockInformation({ stockUnits: 12 });

        assert.deepEqual(stock.toJSON(), {
            stockUnits: 12
        });
    });

    await t.test('is immutable', () => {
        const stock = new StockInformation({ stockUnits: 10 });

        assert.equal(Object.isFrozen(stock), true);
        assert.equal(Object.isFrozen(stock.stockUnits), true);
    });
});
