const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ValidationError = require('../../../src/application/errors/ValidationError');
const UpdateDefaultPizzaConfigurationService = require(
    '../../../src/application/predefinedPizza/UpdateDefaultPizzaConfigurationService'
);
const { TYPES, makeComponent, makePredefinedPizza } = require('../fixtures');

describe('BCK10 - UpdateDefaultPizzaConfigurationService', () => {
    let pizza;
    let productRepository;
    let validator;
    let service;

    beforeEach(() => {
        pizza = makePredefinedPizza(['dough-1']);

        productRepository = {
            findById: mock.fn(async () => pizza),
            update: mock.fn(async product => product)
        };

        validator = { validate: mock.fn(async () => {}) };

        service = new UpdateDefaultPizzaConfigurationService(
            productRepository,
            validator
        );
    });

    test('replaces and persists the default configuration', async () => {
        const result = await service.execute('pizza-1', {
            components: ['dough-1', 'cheese-1']
        });

        assert.deepStrictEqual(result.defaultPizzaConfiguration, {
            components: ['dough-1', 'cheese-1']
        });
        assert.strictEqual(validator.validate.mock.callCount(), 1);
        assert.strictEqual(productRepository.update.mock.callCount(), 1);
    });

    test('does not persist an invalid configuration', async () => {
        validator.validate.mock.mockImplementation(async () => {
            throw new ValidationError('invalid configuration');
        });

        await assert.rejects(
            service.execute('pizza-1', { components: ['cheese-1'] }),
            ValidationError
        );

        assert.strictEqual(productRepository.update.mock.callCount(), 0);
    });

    test('returns 404 for a nonexistent product', async () => {
        productRepository.findById.mock.mockImplementation(async () => null);

        await assert.rejects(
            service.execute('missing', { components: [] }),
            NotFoundError
        );
    });

    test('returns 404 for a product that is not a predefined pizza', async () => {
        productRepository.findById.mock.mockImplementation(
            async () => makeComponent('dough-1', TYPES.dough)
        );

        await assert.rejects(
            service.execute('dough-1', { components: [] }),
            { message: 'Predefined pizza not found.' }
        );

        assert.strictEqual(productRepository.update.mock.callCount(), 0);
    });
});
