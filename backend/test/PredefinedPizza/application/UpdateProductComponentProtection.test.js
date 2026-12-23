
const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const ConflictError = require('../../../src/application/errors/ConflictError');
const UpdateProductService = require(
    '../../../src/application/product/UpdateProductService'
);

const { TYPES, makeComponent } = require('../fixtures');

describe('BCK10 - UpdateProductService protects default pizza configurations', () => {
    let component;
    let productRepository;
    let service;

    beforeEach(() => {
        // Também vendável, para poder deixar de ser componente sem violar as regras do Product.
        component = makeComponent('cheese-1', TYPES.cheese, {
            isSellable: true,
            sellingInformation: {
                price: 2.50
            }
        });

        productRepository = {
            findById: mock.fn(async () => component),

            update: mock.fn(async product => product),

            isUsedInDefaultPizzaConfiguration: mock.fn(
                async () => true
            ),

            isUsedInRecipe: mock.fn(async () => false)
        };

        service = new UpdateProductService(
            productRepository,
            {
                validate: mock.fn(async () => true)
            }
        );
    });

    test('rejects removing the pizza component designation of a component in use', async () => {
        await assert.rejects(
            service.execute('cheese-1', {
                pizzaComponentTypeCode: null
            }),
            error =>
                error instanceof ConflictError &&
                error.message ===
                    'Product is used in a predefined pizza default configuration and must remain a pizza component.'
        );

        assert.strictEqual(
            productRepository.update.mock.callCount(),
            0
        );
    });

    test('allows removing the designation when the component is not in use', async () => {
        productRepository.isUsedInDefaultPizzaConfiguration.mock.mockImplementation(
            async () => false
        );

        const result = await service.execute('cheese-1', {
            pizzaComponentTypeCode: null
        });

        assert.strictEqual(
            result.pizzaComponentTypeCode,
            null
        );

        assert.strictEqual(
            result.isSellable,
            true
        );

        assert.strictEqual(
            productRepository.update.mock.callCount(),
            1
        );
    });

    test('does not check usage for other changes', async () => {
        await service.execute('cheese-1', {
            name: 'Mozzarella'
        });

        assert.strictEqual(
            productRepository.isUsedInDefaultPizzaConfiguration.mock.callCount(),
            0
        );

        assert.strictEqual(
            productRepository.update.mock.callCount(),
            1
        );
    });
});
