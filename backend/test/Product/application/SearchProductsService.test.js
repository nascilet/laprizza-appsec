const { test } = require('node:test');
const assert = require('node:assert/strict');

const SearchProductsService = require('../../../src/application/product/SearchProductsService');
const ValidationError = require('../../../src/application/errors/ValidationError');

function setup() {
    const repository = {
        filters: null,

        async search(filters) {
            this.filters = filters;
            return [{ id: 'product-1' }];
        }
    };

    return {
        repository,
        service: new SearchProductsService(repository)
    };
}

test('searches without filters', async () => {
    const { repository, service } = setup();

    const result = await service.execute();

    assert.equal(result.length, 1);
    assert.deepEqual(repository.filters, {});
});

test('passes supported filters to repository', async () => {
    const { repository, service } = setup();

    const filters = {
        name: 'Mozzarella',
        categoryCode: 'category-1',
        allergenCode: 'milk',
        pizzaComponentTypeCode: 'cheese-type',
        isSellable: 'false',
        stockControlled: true,
        isPizzaComponent: 'true',
        isPredefinedPizza: 'false',
        active: true,
        limit: '10',
        skip: '0'
    };

    await service.execute(filters);

    assert.deepEqual(repository.filters, filters);
});

test('rejects invalid filter containers', async () => {
    const { service } = setup();

    for (const value of [null, [], 'invalid']) {
        await assert.rejects(
            () => service.execute(value),
            ValidationError
        );
    }
});

test('rejects unsupported filters', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute({ unknown: 'x' }),
        ValidationError
    );
});

test('rejects invalid boolean filters', async () => {
    const { service } = setup();

    for (const key of [
        'isSellable',
        'stockControlled',
        'isPizzaComponent',
        'isPredefinedPizza',
        'active'
    ]) {
        await assert.rejects(
            () => service.execute({ [key]: 'yes' }),
            ValidationError
        );
    }
});

test('rejects invalid text filters', async () => {
    const { service } = setup();

    for (const key of [
        'name',
        'categoryCode',
        'allergenCode',
        'pizzaComponentTypeCode'
    ]) {
        for (const value of ['', '  ', 42]) {
            await assert.rejects(
                () => service.execute({ [key]: value }),
                ValidationError
            );
        }
    }
});

test('accepts pagination boundaries', async () => {
    const { service } = setup();

    await service.execute({ limit: '1', skip: '0' });
    await service.execute({ limit: '100', skip: '20' });
});

test('rejects invalid limit values', async () => {
    const { service } = setup();

    for (const limit of ['0', '101', '-1', '1.5', 'abc']) {
        await assert.rejects(
            () => service.execute({ limit }),
            ValidationError
        );
    }
});

test('rejects invalid skip values', async () => {
    const { service } = setup();

    for (const skip of [
        '-1',
        '1.5',
        'abc',
        '9007199254740992'
    ]) {
        await assert.rejects(
            () => service.execute({ skip }),
            ValidationError
        );
    }
});

test('rejects conflicting pizza component filters', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute({
            pizzaComponentTypeCode: 'cheese-type',
            isPizzaComponent: 'false'
        }),
        ValidationError
    );
});

test('accepts compatible pizza component filters', async () => {
    const { repository, service } = setup();

    await service.execute({
        pizzaComponentTypeCode: 'cheese-type',
        isPizzaComponent: 'true'
    });

    assert.equal(
        repository.filters.pizzaComponentTypeCode,
        'cheese-type'
    );
});
