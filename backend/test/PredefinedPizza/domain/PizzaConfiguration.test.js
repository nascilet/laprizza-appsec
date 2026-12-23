const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const PizzaConfiguration = require('../../../src/domain/product/PizzaConfiguration');

describe('BCK10 - PizzaConfiguration Value Object', () => {
    test('creates a configuration with trimmed component identifiers', () => {
        const configuration = new PizzaConfiguration({
            components: [' dough-1 ', 'sauce-1']
        });

        assert.deepStrictEqual(configuration.toJSON(), {
            components: ['dough-1', 'sauce-1']
        });
        assert.strictEqual(configuration.includes('dough-1'), true);
        assert.strictEqual(configuration.includes('cheese-1'), false);
    });

    test('allows an empty selection, leaving cardinality to the component types', () => {
        const configuration = new PizzaConfiguration({ components: [] });

        assert.deepStrictEqual(configuration.toJSON(), { components: [] });
    });

    test('rejects the same component more than once', () => {
        assert.throws(
            () => new PizzaConfiguration({ components: ['dough-1', 'dough-1'] }),
            {
                name: 'DomainValidationError',
                message: 'The same pizza component cannot occur more than once in a pizza configuration.'
            }
        );
    });

    test('rejects components that are not an array', () => {
        for (const components of [undefined, null, 'dough-1', {}]) {
            assert.throws(
                () => new PizzaConfiguration({ components }),
                { name: 'DomainValidationError' }
            );
        }
    });

    test('rejects invalid component identifiers', () => {
        for (const id of ['', '   ', null, 42]) {
            assert.throws(
                () => new PizzaConfiguration({ components: [id] }),
                {
                    name: 'DomainValidationError',
                    message: 'Pizza component identifier is required.'
                }
            );
        }
    });

    test('rejects a configuration bound to a pizza size', () => {
        assert.throws(
            () => new PizzaConfiguration({ sizeId: 'size-1', components: [] }),
            {
                name: 'DomainValidationError',
                message: 'Pizza configuration field is not supported: sizeId.'
            }
        );
    });

    test('is immutable', () => {
        const configuration = new PizzaConfiguration({ components: ['dough-1'] });

        assert.throws(() => configuration.components.push('cheese-1'), TypeError);
        assert.deepStrictEqual(configuration.toJSON(), { components: ['dough-1'] });
    });
});
