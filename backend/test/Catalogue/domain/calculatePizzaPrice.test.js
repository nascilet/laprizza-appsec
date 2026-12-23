const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const calculatePizzaPrice = require('../../../src/domain/product/calculatePizzaPrice');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const { SIZES, makeComponents } = require('../fixtures');

describe('BCK11 - calculatePizzaPrice', () => {
    test('sums the component prices for the pizza size', () => {
        assert.strictEqual(calculatePizzaPrice(makeComponents(), SIZES.small.code), 3.5);
        assert.strictEqual(calculatePizzaPrice(makeComponents(), SIZES.large.code), 5.5);
    });

    test('avoids floating-point rounding errors', () => {
        const components = [0.1, 0.2].map(price => ({
            id: `component-${price}`,
            findComponentSizeConfiguration: () => ({ price })
        }));

        assert.strictEqual(calculatePizzaPrice(components, SIZES.small.code), 0.3);
    });

    test('rejects a component without configuration for the size', () => {
        assert.throws(
            () => calculatePizzaPrice(makeComponents(), 'UNKNOWN_SIZE'),
            DomainValidationError
        );
    });

    test('rejects a pizza without components', () => {
        assert.throws(
            () => calculatePizzaPrice([], SIZES.small.code),
            DomainValidationError
        );
    });
});