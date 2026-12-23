
const { describe, test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const ValidationError = require('../../../src/application/errors/ValidationError');
const DefaultPizzaConfigurationValidator = require(
    '../../../src/application/predefinedPizza/DefaultPizzaConfigurationValidator'
);

const {
    TYPES,
    makeComponent,
    makePredefinedPizza,
    makeProductRepository,
    makeComponentTypeRepository
} = require('../fixtures');

describe('BCK10 - DefaultPizzaConfigurationValidator', () => {
    let validator;

    beforeEach(() => {
        const products = [
            makeComponent('dough-1', TYPES.dough),
            makeComponent('dough-2', TYPES.dough),
            makeComponent('sauce-1', TYPES.sauce),
            makeComponent('cheese-1', TYPES.cheese),
            makeComponent('cheese-2', TYPES.cheese),
            makeComponent('topping-1', TYPES.topping),
            makeComponent('topping-2', TYPES.topping),
            makeComponent('topping-3', TYPES.topping),

            makeComponent('inactive-1', TYPES.topping, {
                active: false
            }),

            makeComponent('unknown-type-1', {
                code: 'MISSING_TYPE'
            }),

            // Produto vendável, mas não é componente de pizza.
            new Product({
                id: 'drink-1',
                name: 'Water',
                description: 'Still water',
                categoryCode: 'category-2',
                isSellable: true,
                sellingInformation: {
                    price: 1.50
                },
                pizzaComponentTypeCode: null
            }),

            makePredefinedPizza(['dough-1'], {
                id: 'other-pizza'
            })
        ];

        validator = new DefaultPizzaConfigurationValidator({
            productRepository: makeProductRepository(products),
            pizzaComponentTypeRepository: makeComponentTypeRepository()
        });
    });

    const expectInvalid = (components, message) =>
        assert.rejects(
            validator.validate(
                makePredefinedPizza(components)
            ),
            error =>
                error instanceof ValidationError &&
                error.message === message
        );

    test('accepts a configuration that satisfies every rule', async () => {
        await validator.validate(
            makePredefinedPizza([
                'dough-1',
                'sauce-1',
                'cheese-1',
                'topping-1',
                'topping-2',
                'topping-3'
            ])
        );
    });

    test('accepts optional types without components', async () => {
        await validator.validate(
            makePredefinedPizza(['dough-1'])
        );
    });

    test('rejects a missing mandatory type (minimum cardinality)', () =>
        expectInvalid(
            ['sauce-1', 'cheese-1'],
            'Default pizza configuration requires at least 1 component(s) of type Base Dough.'
        )
    );

    test('rejects too many components of a type (maximum cardinality)', () =>
        expectInvalid(
            ['dough-1', 'cheese-1', 'cheese-2'],
            'Default pizza configuration allows at most 1 component(s) of type Cheese.'
        )
    );

    test('rejects two base doughs', () =>
        expectInvalid(
            ['dough-1', 'dough-2'],
            'Default pizza configuration allows at most 1 component(s) of type Base Dough.'
        )
    );

    test('rejects a nonexistent component', () =>
        expectInvalid(
            ['dough-1', 'missing-1'],
            'Pizza component does not exist: missing-1'
        )
    );

    test('rejects a product that is not a pizza component', () =>
        expectInvalid(
            ['dough-1', 'drink-1'],
            'Product is not a pizza component: drink-1'
        )
    );

    test('rejects an inactive pizza component', () =>
        expectInvalid(
            ['dough-1', 'inactive-1'],
            'Inactive products cannot be included in a default pizza configuration: inactive-1'
        )
    );

    test('rejects another predefined pizza as a component', () =>
        expectInvalid(
            ['dough-1', 'other-pizza'],
            'Product is not a pizza component: other-pizza'
        )
    );

    test('rejects the predefined pizza as a component of itself', () =>
        expectInvalid(
            ['dough-1', 'pizza-1'],
            'A predefined pizza cannot be a component of its own configuration.'
        )
    );

    test('rejects a component whose type no longer exists', () =>
        expectInvalid(
            ['dough-1', 'unknown-type-1'],
            'Pizza component type does not exist: MISSING_TYPE'
        )
    );
});
