'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const buildPlanningDatasets = require('../../../src/application/planningExecution/buildPlanningDatasets');
const GetPlanningDatasetService = require('../../../src/application/planning/GetPlanningDatasetService');

const units = value => ({ value });

// Same shape as the Product domain objects returned by the repository.
function product(id, overrides = {}) {
    return {
        id,
        productionMode: null,
        recipe: null,
        defaultPizzaConfiguration: null,
        componentSizeConfigurations: [],
        sellingInformation: null,
        stockInformation: null,
        ...overrides
    };
}

const MEDIUM = 'size-medium';
const LARGE = 'size-large';

const dough = product('dough', {
    productionMode: 'INTERNAL',
    recipe: { items: [{ productId: 'flour', quantity: 200 }, { productId: 'yeast', quantity: 5 }] },
    stockInformation: { stockUnits: units(4) },
    componentSizeConfigurations: [{ pizzaSizeCode: MEDIUM, stockUnitsConsumed: units(1) }]
});
const cheese = product('cheese', {
    stockInformation: { stockUnits: units(300) },
    componentSizeConfigurations: [
        { pizzaSizeCode: MEDIUM, stockUnitsConsumed: units(80) },
        { pizzaSizeCode: LARGE, stockUnitsConsumed: units(120) }
    ]
});
const sauce = product('sauce', {
    productionMode: 'PURCHASED',
    recipe: { items: [{ productId: 'tomato', quantity: 50 }] },
    stockInformation: { stockUnits: units(0) },
    componentSizeConfigurations: [{ pizzaSizeCode: MEDIUM, stockUnitsConsumed: units(1) }]
});
const flour = product('flour', { stockInformation: { stockUnits: units(1000) } });
const yeast = product('yeast', { stockInformation: { stockUnits: units(50) } });
const tomato = product('tomato', { stockInformation: { stockUnits: units(500) } });
const pizza = product('pizza', { defaultPizzaConfiguration: { components: ['dough', 'sauce', 'cheese'] } });
const water = product('water', {
    sellingInformation: { price: 1, stockUnitsConsumed: units(1) },
    stockInformation: { stockUnits: units(24) }
});
const sixPack = product('six-pack', {
    sellingInformation: { price: 5, stockUnitsConsumed: units(6) },
    stockInformation: { stockUnits: units(60) }
});

const PRODUCTS = [dough, cheese, sauce, flour, yeast, tomato, pizza, water, sixPack];

const forecast = entries => ({ id: 'f1', version: 1, entries });

const definition = (datasets, itemId) => datasets.bom.find(item => item.itemId === itemId);

// AI02 / AI06: the datasets sent to Prolog are built from the actual back-end data.
describe('buildPlanningDatasets', () => {
    test('a pizza forecast becomes a pizza entry identified by product and size', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([{ date: '2027-01-11', productId: 'pizza', pizzaSizeCode: MEDIUM, quantity: 5 }]),
            products: PRODUCTS
        });

        assert.deepEqual(datasets.forecasts, [
            { type: 'pizza', date: '2027-01-11', product: 'pizza', size: MEDIUM, quantity: 5 }
        ]);
    });

    test('the pizza for a size is an assembly of its default components with their size consumption', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([{ date: '2027-01-11', productId: 'pizza', pizzaSizeCode: MEDIUM, quantity: 5 }]),
            products: PRODUCTS
        });

        assert.deepEqual(definition(datasets, `pizza_${MEDIUM}`), {
            type: 'assembly',
            itemId: `pizza_${MEDIUM}`,
            components: [
                { itemId: 'dough', quantity: 1 },
                { itemId: 'sauce', quantity: 1 },
                { itemId: 'cheese', quantity: 80 }
            ]
        });
    });

    test('produced aggregates are expanded by their recipe, purchased ones are not, the rest are raw', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([{ date: '2027-01-11', productId: 'pizza', pizzaSizeCode: MEDIUM, quantity: 1 }]),
            products: PRODUCTS
        });

        assert.deepEqual(definition(datasets, 'dough'), {
            type: 'assembly',
            itemId: 'dough',
            components: [{ itemId: 'flour', quantity: 200 }, { itemId: 'yeast', quantity: 5 }]
        });
        assert.deepEqual(definition(datasets, 'sauce'), { type: 'purchased', itemId: 'sauce' });
        assert.deepEqual(definition(datasets, 'cheese'), { type: 'raw', itemId: 'cheese' });
        assert.deepEqual(definition(datasets, 'flour'), { type: 'raw', itemId: 'flour' });
        // A purchased aggregate is never expanded, so its ingredients are not needed.
        assert.equal(definition(datasets, 'tomato'), undefined);
    });

    test('a pizza with a component not configured for the size is left undefined (missing information)', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([{ date: '2027-01-11', productId: 'pizza', pizzaSizeCode: LARGE, quantity: 1 }]),
            products: PRODUCTS
        });

        assert.equal(definition(datasets, `pizza_${LARGE}`), undefined);
    });

    test('a directly sold product uses its stock consumption per sale', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([
                { date: '2027-01-11', productId: 'water', pizzaSizeCode: null, quantity: 30 },
                { date: '2027-01-11', productId: 'six-pack', pizzaSizeCode: null, quantity: 2 }
            ]),
            products: PRODUCTS
        });

        assert.deepEqual(datasets.forecasts, [
            { type: 'direct', date: '2027-01-11', product: 'water', quantity: 30 },
            { type: 'direct', date: '2027-01-11', product: 'six-pack:sale', quantity: 2 }
        ]);
        assert.deepEqual(definition(datasets, 'water'), { type: 'raw', itemId: 'water' });
        assert.deepEqual(definition(datasets, 'six-pack:sale'), {
            type: 'assembly',
            itemId: 'six-pack:sale',
            components: [{ itemId: 'six-pack', quantity: 6 }]
        });
    });

    test('non-stock sales and zero stock consumption do not create requirements', () => {
        const date = '2027-01-11';
        const products = [
            product('no-stock', { sellingInformation: { price: 1 } }),
            product('zero-consumption', {
                sellingInformation: { price: 1, stockUnitsConsumed: units(0) },
                stockInformation: { stockUnits: units(24) }
            }),
            product('missing-rule', {
                sellingInformation: { price: 1 },
                stockInformation: { stockUnits: units(24) }
            })
        ];
        const datasets = buildPlanningDatasets({
            products,
            forecast: forecast(products.map(({ id }) => ({ date, productId: id, quantity: 5 })))
        });

        assert.deepEqual(datasets.forecasts, [
            { type: 'direct', date, product: 'missing-rule:sale', quantity: 5 }
        ]);
        assert.deepEqual(datasets.bom, []);
    });

    test('each item is defined once even when several forecasts use it', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([
                { date: '2027-01-11', productId: 'pizza', pizzaSizeCode: MEDIUM, quantity: 1 },
                { date: '2027-01-12', productId: 'pizza', pizzaSizeCode: MEDIUM, quantity: 2 }
            ]),
            products: PRODUCTS
        });

        const ids = datasets.bom.map(item => item.itemId);
        assert.equal(ids.length, new Set(ids).size);
    });

    test('stock is the stored stock of the stock-controlled products, and offers come from the scenario', () => {
        const offers = [{ offerId: 'S:cheese', itemId: 'cheese', supplierId: 'S', packageSize: 100, packagePrice: 3, leadDays: 1 }];

        const datasets = buildPlanningDatasets({
            forecast: forecast([]),
            products: [cheese, pizza],
            offers
        });

        assert.deepEqual(datasets.stock, [{ itemId: 'cheese', quantity: 300 }]);
        assert.deepEqual(datasets.offers, offers);
        assert.deepEqual(datasets.deliveries, []);
        assert.deepEqual(datasets.itemUnits, []);
    });

    test('the stock unit of each item is identified', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([]),
            products: [{ ...cheese, measurementUnit: 'G' }, { ...dough, measurementUnit: 'UNIT' }, pizza]
        });

        assert.deepEqual(datasets.itemUnits, [
            { itemId: 'cheese', unit: 'g' },
            { itemId: 'dough', unit: 'unit' }
        ]);
    });

    test('a forecast product that no longer exists is not invented', () => {
        const datasets = buildPlanningDatasets({
            forecast: forecast([{ date: '2027-01-11', productId: 'deleted', pizzaSizeCode: null, quantity: 1 }]),
            products: PRODUCTS
        });

        assert.equal(definition(datasets, 'deleted'), undefined);
    });
});

describe('GetPlanningDatasetService - forecast executions', () => {
    const EXECUTION_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const DATASETS = {
        forecasts: [{ type: 'direct', date: '2027-01-11', product: 'water', quantity: 1 }],
        bom: [{ type: 'raw', itemId: 'water' }],
        stock: [],
        deliveries: [],
        offers: [],
        itemUnits: []
    };

    const service = ({ demoEnabled = false, execution = null } = {}) => new GetPlanningDatasetService(
        { findByForecastId: async () => null },
        { planningDemoEnabled: demoEnabled },
        { findById: async id => (execution && id === execution.id ? execution : null) }
    );

    const execution = { id: EXECUTION_ID, simulated: true, inputs: { planningDatasets: DATASETS } };

    test('serves the datasets kept in the execution even when the demonstration data is disabled', async () => {
        const result = await service({ execution }).execute(EXECUTION_ID, 'bom');

        assert.deepEqual(result.data, DATASETS.bom);
        assert.equal(result.source, 'SIMULATED');
        assert.equal(result.executionId, EXECUTION_ID);
    });

    test('every dataset of the same execution has the same snapshot id', async () => {
        const target = service({ execution });
        const ids = await Promise.all(GetPlanningDatasetService.ALLOWED_DATASETS
            .map(async dataset => (await target.execute(EXECUTION_ID, dataset)).snapshotId));

        assert.equal(new Set(ids).size, 1);
    });

    test('maps the item-units dataset name', async () => {
        const result = await service({ execution }).execute(EXECUTION_ID, 'item-units');

        assert.deepEqual(result.data, []);
    });

    test('an execution without datasets (created before AI06) falls back to the other sources', async () => {
        await assert.rejects(
            service({ execution: { ...execution, inputs: {} } }).execute(EXECUTION_ID, 'bom'),
            error => error.reason === 'DEMO_DISABLED'
        );
    });

    test('identifiers that are not executions are not looked up as executions', async () => {
        await assert.rejects(
            service({ demoEnabled: true }).execute('forecast-x', 'bom'),
            error => error.reason === 'SCENARIO_NOT_FOUND'
        );
    });
});
