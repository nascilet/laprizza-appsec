'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const buildPlanningDatasets = require('../../../src/application/planningExecution/buildPlanningDatasets');
const GetPlanningDatasetService = require('../../../src/application/planning/GetPlanningDatasetService');
const SupplierScenarioPlanningAssembler = require('../../../src/application/supplier/SupplierScenarioPlanningAssembler');

const units = value => ({ value });

function product(id, overrides = {}) {
    return {
        id,
        productionMode: null,
        recipe: null,
        defaultPizzaConfiguration: null,
        componentSizeConfigurations: [],
        sellingInformation: null,
        stockInformation: null,
        measurementUnit: null,
        ...overrides
    };
}

const flour = product('flour', {
    measurementUnit: 'G',
    stockInformation: { stockUnits: units(1000) },
    componentSizeConfigurations: [{ pizzaSizeCode: 'M', stockUnitsConsumed: units(250) }]
});
const pizza = product('marg', { defaultPizzaConfiguration: { components: ['flour'] } });

const EXECUTION_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_EXECUTION_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function service(executions) {
    return new GetPlanningDatasetService(
        { findByForecastId: async () => null },
        { planningDemoEnabled: false },
        { findById: async id => executions.find(execution => execution.id === id) ?? null }
    );
}

function execution(id, simulated, planningDatasets) {
    return { id, simulated, inputs: { planningDatasets } };
}

describe('AI06 - planning inputs read by the Prolog knowledge base', () => {
    test('only planning data is sent: customer data in a forecast entry is never copied', () => {
        const datasets = buildPlanningDatasets({
            forecast: {
                entries: [{
                    date: '2027-01-11',
                    productId: 'marg',
                    pizzaSizeCode: 'M',
                    quantity: 2,
                    orderId: 'order-1',
                    customerName: 'Ana Silva',
                    customerEmail: 'ana@example.com',
                    dietaryProfile: ['GLUTEN']
                }]
            },
            products: [flour, pizza]
        });

        assert.deepEqual(datasets.forecasts, [{
            type: 'pizza',
            date: '2027-01-11',
            product: 'marg',
            size: 'M',
            quantity: 2,
            orderId: 'order-1'
        }]);
        assert.doesNotMatch(JSON.stringify(datasets), /Ana Silva|ana@example\.com|dietary|customer/i);
    });

    test('each offer keeps its product, price in EUR, quoted stock units and lead time', () => {
        const offers = new SupplierScenarioPlanningAssembler().toPlanningOffers({
            offers: [
                { supplierId: 'sup-1', productId: 'flour', stockUnits: 1000, priceEur: 2.5, leadTimeDays: 2, supplyLimit: null },
                { supplierId: 'sup-2', productId: 'flour', stockUnits: 500, priceEur: 1.4, leadTimeDays: 0, supplyLimit: 2000 }
            ]
        });

        assert.deepEqual(offers, [
            { offerId: 'sup-1:flour', itemId: 'flour', supplierId: 'sup-1', packageSize: 1000, packagePrice: 2.5, leadDays: 2 },
            { offerId: 'sup-2:flour', itemId: 'flour', supplierId: 'sup-2', packageSize: 500, packagePrice: 1.4, leadDays: 0, availablePackages: 4 }
        ]);
    });

    test('an execution with only actual inputs is served as ACTUAL', async () => {
        const result = await service([execution(EXECUTION_ID, false, { stock: [] })])
            .execute(EXECUTION_ID, 'stock');

        assert.equal(result.source, 'ACTUAL');
    });

    test('an execution with any simulated input is served as SIMULATED', async () => {
        const result = await service([execution(EXECUTION_ID, true, { stock: [] })])
            .execute(EXECUTION_ID, 'stock');

        assert.equal(result.source, 'SIMULATED');
    });

    test('the snapshot identifies the version of the inputs: different data never shares a snapshot id', async () => {
        const target = service([
            execution(EXECUTION_ID, false, { stock: [{ itemId: 'flour', quantity: 1000 }] }),
            execution(OTHER_EXECUTION_ID, false, { stock: [{ itemId: 'flour', quantity: 999 }] })
        ]);

        const first = await target.execute(EXECUTION_ID, 'stock');
        const again = await target.execute(EXECUTION_ID, 'stock');
        const other = await target.execute(OTHER_EXECUTION_ID, 'stock');

        assert.equal(first.snapshotId, again.snapshotId);
        assert.equal(first.version, again.version);
        assert.notEqual(first.version, other.version);
        assert.notEqual(first.snapshotId, other.snapshotId);
    });

    test('reading the inputs does not change the stored execution', async () => {
        const stored = execution(EXECUTION_ID, false, {
            forecasts: [],
            bom: [],
            stock: [{ itemId: 'flour', quantity: 1000 }],
            deliveries: [],
            offers: [],
            itemUnits: []
        });
        const before = JSON.stringify(stored);
        const target = service([stored]);

        await Promise.all(GetPlanningDatasetService.ALLOWED_DATASETS
            .map(dataset => target.execute(EXECUTION_ID, dataset)));

        assert.equal(JSON.stringify(stored), before);
    });
});