const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const ComponentSizeConfiguration = require(
    '../../../src/domain/product/ComponentSizeConfiguration'
);
const DomainValidationError = require(
    '../../../src/domain/errors/DomainValidationError'
);

const SIZE_ID = 'SMALL';

describe('BCK08 - ComponentSizeConfiguration Domain', () => {
    test('creates a configuration without stock units', () => {
        const configuration = new ComponentSizeConfiguration({
            pizzaSizeCode: SIZE_ID,
            price: 0.8
        });

        assert.deepStrictEqual(configuration.toJSON(), {
            pizzaSizeCode: SIZE_ID,
            price: 0.8,
            stockUnitsConsumed: null
        });
    });

    test('creates a configuration with stock units', () => {
        const configuration = new ComponentSizeConfiguration({
            pizzaSizeCode: SIZE_ID,
            price: 1.2,
            stockUnitsConsumed: 2
        });

        assert.strictEqual(configuration.toJSON().stockUnitsConsumed, 2);
    });

    test('accepts a zero price and zero stock units', () => {
        const configuration = new ComponentSizeConfiguration({
            pizzaSizeCode: SIZE_ID,
            price: 0,
            stockUnitsConsumed: 0
        });

        assert.strictEqual(configuration.price, 0);
        assert.strictEqual(configuration.toJSON().stockUnitsConsumed, 0);
    });

    test('rejects a missing pizza size', () => {
        for (const pizzaSizeCode of [undefined, null, '', '   ', 1]) {
            assert.throws(
                () => new ComponentSizeConfiguration({ pizzaSizeCode, price: 1 }),
                DomainValidationError
            );
        }
    });

    test('rejects invalid prices', () => {
        for (const price of [-1, '1', null, undefined, Number.NaN, Infinity]) {
            assert.throws(
                () => new ComponentSizeConfiguration({ pizzaSizeCode: SIZE_ID, price }),
                DomainValidationError
            );
        }
    });

    test('rejects invalid stock units', () => {
        for (const stockUnitsConsumed of [-1, 1.5, '2']) {
            assert.throws(
                () => new ComponentSizeConfiguration({
                    pizzaSizeCode: SIZE_ID,
                    price: 1,
                    stockUnitsConsumed
                }),
                DomainValidationError
            );
        }
    });

    test('is immutable', () => {
        const configuration = new ComponentSizeConfiguration({
            pizzaSizeCode: SIZE_ID,
            price: 1
        });

        assert.ok(Object.isFrozen(configuration));
    });

    test('removes stock units keeping the other values', () => {
        const configuration = new ComponentSizeConfiguration({
            pizzaSizeCode: SIZE_ID,
            price: 1.2,
            stockUnitsConsumed: 2
        });

        assert.deepStrictEqual(configuration.withoutStockUnits().toJSON(), {
            pizzaSizeCode: SIZE_ID,
            price: 1.2,
            stockUnitsConsumed: null
        });
    });
});