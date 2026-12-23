
const test = require('node:test');
const assert = require('node:assert/strict');

const SearchStockService = require('../../../src/application/stock/SearchStockService');
const ValidationError = require('../../../src/application/errors/ValidationError');

function createProduct(id, stockUnits) {
    return {
        id,
        name: `Product ${id}`,
        categoryCode: 'CAT-001',
        pizzaComponentTypeCode: 'TYPE-001',
        active: true,
        measurementUnit: 'G',
        stockInformation: {
            stockUnits: {
                value: stockUnits
            }
        }
    };
}

function createSearchService(products = []) {
    return {
        calls: [],

        async execute(filters) {
            this.calls.push(filters);
            return products;
        }
    };
}

test('BCK09 - SearchStockService', async (t) => {
    await t.test('lists stock-controlled products', async () => {
        const searchService = createSearchService([
            createProduct('PROD-001', 10),
            createProduct('PROD-002', 5)
        ]);

        const service = new SearchStockService(searchService);

        const result = await service.execute();

        assert.deepEqual(result, [
            {
                productId: 'PROD-001',
                productName: 'Product PROD-001',
                categoryCode: 'CAT-001',
                pizzaComponentTypeCode: 'TYPE-001',
                active: true,
                stockUnits: 10,
                measurementUnit: 'G'
            },
            {
                productId: 'PROD-002',
                productName: 'Product PROD-002',
                categoryCode: 'CAT-001',
                pizzaComponentTypeCode: 'TYPE-001',
                active: true,
                stockUnits: 5,
                measurementUnit: 'G'
            }
        ]);

        assert.deepEqual(searchService.calls, [
            { stockControlled: true }
        ]);
    });

    await t.test('returns an empty list when no products match', async () => {
        const searchService = createSearchService([]);
        const service = new SearchStockService(searchService);

        const result = await service.execute();

        assert.deepEqual(result, []);
    });

    await t.test('preserves supported search filters', async () => {
        const searchService = createSearchService([]);
        const service = new SearchStockService(searchService);

        await service.execute({
            name: 'Mozzarella',
            categoryCode: 'CAT-001',
            active: true
        });

        assert.deepEqual(searchService.calls[0], {
            name: 'Mozzarella',
            categoryCode: 'CAT-001',
            active: true,
            stockControlled: true
        });
    });

    await t.test('always enforces stock control', async () => {
        const searchService = createSearchService([]);
        const service = new SearchStockService(searchService);

        await service.execute({
            stockControlled: 'true'
        });

        assert.equal(
            searchService.calls[0].stockControlled,
            true
        );
    });

    await t.test('rejects invalid filter containers', async () => {
        const searchService = createSearchService([]);
        const service = new SearchStockService(searchService);

        for (const filters of [null, 'name', 123, []]) {
            await assert.rejects(
                () => service.execute(filters),
                ValidationError
            );
        }

        assert.equal(searchService.calls.length, 0);
    });

    await t.test('rejects stockControlled=false', async () => {
        const searchService = createSearchService([]);
        const service = new SearchStockService(searchService);

        for (const value of [false, 'false', 0, null]) {
            await assert.rejects(
                () => service.execute({
                    stockControlled: value
                }),
                ValidationError
            );
        }

        assert.equal(searchService.calls.length, 0);
    });

    await t.test('includes zero-stock products', async () => {
        const searchService = createSearchService([
            createProduct('PROD-003', 0)
        ]);

        const service = new SearchStockService(searchService);

        const result = await service.execute();

        assert.equal(result.length, 1);
        assert.equal(result[0].stockUnits, 0);
    });

    await t.test('propagates search service errors', async () => {
        const searchService = {
            async execute() {
                throw new Error('Search unavailable');
            }
        };

        const service = new SearchStockService(searchService);

        await assert.rejects(
            () => service.execute(),
            /Search unavailable/
        );
    });
});
