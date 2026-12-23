const { test } = require('node:test');
const assert = require('node:assert/strict');

const SellingInformation = require('../../../src/domain/product/SellingInformation');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

test('creates selling information with a valid price', () => {
    const information = new SellingInformation({
        price: 8.5
    });

    assert.equal(information.price, 8.5);
});

test('accepts a zero price', () => {
    const information = new SellingInformation({
        price: 0
    });

    assert.equal(information.price, 0);
});

test('rejects a negative price', () => {
    assert.throws(
        () => new SellingInformation({
            price: -1
        }),
        {
            name: 'DomainValidationError',
            message: 'Selling price must be a non-negative finite number.'
        }
    );
});

test('rejects a missing price', () => {
    assert.throws(
        () => new SellingInformation({}),
        DomainValidationError
    );
});

test('rejects a non-numeric or non-finite price', () => {
    for (const price of [
        '10',
        null,
        undefined,
        NaN,
        Infinity,
        -Infinity
    ]) {
        assert.throws(
            () => new SellingInformation({ price }),
            DomainValidationError
        );
    }
});

test('serializes selling information to JSON', () => {
    const information = new SellingInformation({
        price: 12.5
    });

    assert.deepEqual(information.toJSON(), {
        price: 12.5,
        stockUnitsConsumed: null
    });
});

test('selling information is immutable', () => {
    const information = new SellingInformation({
        price: 12.5
    });

    assert.equal(Object.isFrozen(information), true);
});
