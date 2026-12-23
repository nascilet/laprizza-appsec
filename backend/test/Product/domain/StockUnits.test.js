
const test = require('node:test');
const assert = require('node:assert/strict');

const StockUnits = require('../../../src/domain/product/StockUnits');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

test('BCK09 - StockUnits', async (t) => {
    await t.test('creates valid stock units', () => {
        const units = new StockUnits(10);

        assert.equal(units.value, 10);
    });

    await t.test('accepts zero stock units', () => {
        const units = new StockUnits(0);

        assert.equal(units.value, 0);
    });

    await t.test('accepts the maximum safe integer', () => {
        const units = new StockUnits(Number.MAX_SAFE_INTEGER);

        assert.equal(
            units.value,
            Number.MAX_SAFE_INTEGER
        );
    });

    await t.test('rejects negative stock units', () => {
        assert.throws(
            () => new StockUnits(-1),
            DomainValidationError
        );
    });

    await t.test('rejects decimal stock units', () => {
        assert.throws(
            () => new StockUnits(1.5),
            DomainValidationError
        );
    });

    await t.test('rejects non-numeric values', () => {
        const invalidValues = [
            '10', null, undefined, NaN, Infinity, {}
        ];

        for (const value of invalidValues) {
            assert.throws(
                () => new StockUnits(value),
                DomainValidationError
            );
        }
    });

    await t.test('rejects unsafe integers', () => {
        assert.throws(
            () => new StockUnits(Number.MAX_SAFE_INTEGER + 1),
            DomainValidationError
        );
    });

    await t.test('serializes stock units to JSON', () => {
        const units = new StockUnits(8);

        assert.deepEqual(units.toJSON(), {
            value: 8
        });
    });

    await t.test('is immutable', () => {
        const units = new StockUnits(10);

        assert.equal(Object.isFrozen(units), true);
    });
});
