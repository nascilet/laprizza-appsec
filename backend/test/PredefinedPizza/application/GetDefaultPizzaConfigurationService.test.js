const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const NotFoundError = require('../../../src/application/errors/NotFoundError');
const GetDefaultPizzaConfigurationService = require(
    '../../../src/application/predefinedPizza/GetDefaultPizzaConfigurationService'
);
const {
    TYPES,
    makeComponent,
    makePredefinedPizza,
    makeProductRepository,
    makeComponentTypeRepository
} = require('../fixtures');

describe('BCK10 - GetDefaultPizzaConfigurationService', () => {
    const products = [
        makeComponent('topping-1', TYPES.topping),
        makeComponent('cheese-1', TYPES.cheese, { active: false }),
        makeComponent('dough-1', TYPES.dough),
        makePredefinedPizza(['topping-1', 'cheese-1', 'dough-1'])
    ];

    const service = new GetDefaultPizzaConfigurationService(
        makeProductRepository(products),
        makeComponentTypeRepository()
    );

    test('returns the components ordered by assembly order', async () => {
        const result = await service.execute('pizza-1');

        assert.strictEqual(result.predefinedPizzaId, 'pizza-1');
        assert.strictEqual(result.name, 'Margherita');
        assert.deepStrictEqual(
            result.components.map(component => component.productId),
            ['dough-1', 'cheese-1', 'topping-1']
        );
    });

    test('describes each component and its pizza component type', async () => {
        const result = await service.execute('pizza-1');

        assert.deepStrictEqual(result.components[0], {
            productId: 'dough-1',
            name: 'dough-1',
            active: true,
            pizzaComponentType: {
                code: TYPES.dough.code,
                name: 'Base Dough',
                assemblyOrder: 1
            }
        });
    });

    test('keeps components that became inactive after being configured', async () => {
        const result = await service.execute('pizza-1');

        assert.strictEqual(result.components[1].productId, 'cheese-1');
        assert.strictEqual(result.components[1].active, false);
    });

    test('rejects a product that is not a predefined pizza', async () => {
        await assert.rejects(service.execute('dough-1'), NotFoundError);
    });

    test('rejects a nonexistent predefined pizza', async () => {
        await assert.rejects(service.execute('missing'), NotFoundError);
    });
});
