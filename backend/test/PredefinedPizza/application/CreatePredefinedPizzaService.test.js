const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const ValidationError = require('../../../src/application/errors/ValidationError');
const CreatePredefinedPizzaService = require(
    '../../../src/application/predefinedPizza/CreatePredefinedPizzaService'
);

describe('BCK10 - CreatePredefinedPizzaService', () => {
    let productRepository;
    let referenceValidator;
    let configurationValidator;
    let service;

    const data = {
        name: 'Margherita',
        description: 'Tomato, mozzarella and basil',
        categoryCode: 'category-1',
        allergenCodes: ['allergen-1'],
        components: ['dough-1', 'sauce-1', 'cheese-1']
    };

    beforeEach(() => {
        productRepository = { create: mock.fn(async product => product) };
        referenceValidator = { validate: mock.fn(async () => true) };
        configurationValidator = { validate: mock.fn(async () => {}) };

        service = new CreatePredefinedPizzaService(
            productRepository,
            referenceValidator,
            configurationValidator,
            () => 'pizza-1'
        );
    });

    test('creates a sellable predefined pizza without a fixed price', async () => {
        const pizza = await service.execute(data);

        assert.strictEqual(pizza.id, 'pizza-1');
        assert.strictEqual(pizza.isPredefinedPizza, true);
        assert.strictEqual(pizza.isSellable, true);
        assert.strictEqual(pizza.sellingInformation, null);
        assert.strictEqual(pizza.pizzaComponentTypeCode, null);
        assert.deepStrictEqual(pizza.allergenCodes, ['allergen-1']);
        assert.deepStrictEqual(pizza.defaultPizzaConfiguration, {
            components: ['dough-1', 'sauce-1', 'cheese-1']
        });
        assert.strictEqual(productRepository.create.mock.callCount(), 1);
    });

    test('validates references and the configuration before persisting', async () => {
        await service.execute(data);

        const pizza = productRepository.create.mock.calls[0].arguments[0];

        assert.strictEqual(referenceValidator.validate.mock.calls[0].arguments[0], pizza);
        assert.strictEqual(configurationValidator.validate.mock.calls[0].arguments[0], pizza);
    });

    test('does not persist when the configuration is invalid', async () => {
        configurationValidator.validate.mock.mockImplementation(async () => {
            throw new ValidationError('invalid configuration');
        });

        await assert.rejects(service.execute(data), ValidationError);

        assert.strictEqual(productRepository.create.mock.callCount(), 0);
    });

    test('does not persist when a reference does not exist', async () => {
        referenceValidator.validate.mock.mockImplementation(async () => {
            throw new ValidationError('Product category does not exist.');
        });

        await assert.rejects(service.execute(data), ValidationError);

        assert.strictEqual(configurationValidator.validate.mock.callCount(), 0);
        assert.strictEqual(productRepository.create.mock.callCount(), 0);
    });

    test('rejects duplicated components in the domain', async () => {
        await assert.rejects(
            service.execute({ ...data, components: ['dough-1', 'dough-1'] }),
            { name: 'DomainValidationError' }
        );

        assert.strictEqual(productRepository.create.mock.callCount(), 0);
    });

    test('rejects missing product information in the domain', async () => {
        await assert.rejects(
            service.execute({ ...data, name: '  ' }),
            { name: 'DomainValidationError' }
        );
    });
});
