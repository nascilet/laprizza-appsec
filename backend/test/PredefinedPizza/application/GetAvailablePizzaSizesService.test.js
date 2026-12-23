const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const NotFoundError = require('../../../src/application/errors/NotFoundError');
const GetAvailablePizzaSizesService = require(
    '../../../src/application/predefinedPizza/GetAvailablePizzaSizesService'
);
const {
    TYPES,
    SIZES,
    makeComponent,
    makePredefinedPizza,
    makeProductRepository
} = require('../fixtures');

const pizzaSizeRepository = {
    async search() {
        return [SIZES.small, SIZES.large];
    }
};

function configured(component, sizes) {
    for (const { size, price = 1, stockUnitsConsumed = null } of sizes) {
        component.configureComponentSize({
            pizzaSizeCode: size.code,
            price,
            stockUnitsConsumed
        });
    }

    return component;
}

async function availableSizeNames(components) {
    const products = [
        ...components,
        makePredefinedPizza(components.map(component => component.id))
    ];

    const service = new GetAvailablePizzaSizesService(
        makeProductRepository(products),
        pizzaSizeRepository
    );

    const result = await service.execute('pizza-1');

    return result.availablePizzaSizes.map(size => size.name);
}

async function execute(components) {
    const service = new GetAvailablePizzaSizesService(
        makeProductRepository([
            ...components,
            makePredefinedPizza(components.map(component => component.id))
        ]),
        pizzaSizeRepository
    );

    return service.execute('pizza-1');
}

describe('BCK10 - GetAvailablePizzaSizesService', () => {
    test('explains which component blocks each unavailable size', async () => {
        const cheese = configured(
            makeComponent('cheese-1', TYPES.cheese, { stockInformation: { stockUnits: 2 } }),
            [{ size: SIZES.small, stockUnitsConsumed: 3 }]
        );

        const result = await execute([
            configured(makeComponent('dough-1', TYPES.dough), [
                { size: SIZES.small }, { size: SIZES.large }
            ]),
            cheese
        ]);

        assert.deepStrictEqual(
            result.unavailablePizzaSizes.map(({ pizzaSize, problems }) => [
                pizzaSize.name,
                problems.map(problem => [problem.componentId, problem.reason])
            ]),
            [
                ['Small', [['cheese-1', 'INSUFFICIENT_STOCK']]],
                ['Large', [['cheese-1', 'SIZE_NOT_CONFIGURED']]]
            ]
        );
    });

    test('reports inactive components', async () => {
        const cheese = configured(makeComponent('cheese-1', TYPES.cheese), [{ size: SIZES.small }]);
        cheese.deactivate();

        const result = await execute([
            configured(makeComponent('dough-1', TYPES.dough), [{ size: SIZES.small }]),
            cheese
        ]);

        assert.equal(result.unavailablePizzaSizes[0].problems[0].reason, 'COMPONENT_INACTIVE');
    });

    test('prices an available size from its components', async () => {
        const result = await execute([
            configured(makeComponent('dough-1', TYPES.dough), [{ size: SIZES.small, price: 3.1 }]),
            configured(makeComponent('cheese-1', TYPES.cheese), [{ size: SIZES.small, price: 1.2 }])
        ]);

        assert.equal(result.priceOf(SIZES.small.code), 4.3);
    });

    test('is available in the sizes configured for every component', async () => {
        const names = await availableSizeNames([
            configured(makeComponent('dough-1', TYPES.dough), [
                { size: SIZES.small }, { size: SIZES.large }
            ]),
            configured(makeComponent('cheese-1', TYPES.cheese), [
                { size: SIZES.small }, { size: SIZES.large }
            ])
        ]);

        assert.deepStrictEqual(names, ['Small', 'Large']);
    });

    test('is not available in a size missing for one component', async () => {
        const names = await availableSizeNames([
            configured(makeComponent('dough-1', TYPES.dough), [
                { size: SIZES.small }, { size: SIZES.large }
            ]),
            configured(makeComponent('cheese-1', TYPES.cheese), [
                { size: SIZES.small }
            ])
        ]);

        assert.deepStrictEqual(names, ['Small']);
    });

    test('is not available in any size when a component has no configurations', async () => {
        const names = await availableSizeNames([
            configured(makeComponent('dough-1', TYPES.dough), [{ size: SIZES.small }]),
            makeComponent('cheese-1', TYPES.cheese)
        ]);

        assert.deepStrictEqual(names, []);
    });

    test('requires enough stock units for stock-controlled components', async () => {
        const names = await availableSizeNames([
            configured(makeComponent('dough-1', TYPES.dough), [
                { size: SIZES.small }, { size: SIZES.large }
            ]),
            configured(
                makeComponent('cheese-1', TYPES.cheese, {
                    stockInformation: { stockUnits: 2 }
                }),
                [
                    { size: SIZES.small, stockUnitsConsumed: 2 },
                    { size: SIZES.large, stockUnitsConsumed: 3 }
                ]
            )
        ]);

        assert.deepStrictEqual(names, ['Small']);
    });

    test('is not available when a component became inactive', async () => {
        const cheese = configured(makeComponent('cheese-1', TYPES.cheese), [
            { size: SIZES.small }
        ]);
        cheese.deactivate();

        const names = await availableSizeNames([
            configured(makeComponent('dough-1', TYPES.dough), [{ size: SIZES.small }]),
            cheese
        ]);

        assert.deepStrictEqual(names, []);
    });

    test('keeps calculating component availability for an inactive predefined pizza', async () => {
        const dough = configured(makeComponent('dough-1', TYPES.dough), [
            { size: SIZES.small }
        ]);
        const pizza = makePredefinedPizza([dough.id]);
        pizza.deactivate();
        const names = await availableSizeNames([dough], pizza);
        assert.deepStrictEqual(names, ['Small']);
        assert.equal(pizza.active, false);
    });

    test('rejects a product that is not a predefined pizza', async () => {
        const service = new GetAvailablePizzaSizesService(
            makeProductRepository([makeComponent('dough-1', TYPES.dough)]),
            pizzaSizeRepository
        );

        await assert.rejects(service.execute('dough-1'), NotFoundError);
    });
});
