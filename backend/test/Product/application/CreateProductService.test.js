const { test } = require('node:test');
const assert = require('node:assert/strict');

const CreateProductService = require('../../../src/application/product/CreateProductService');
const ValidationError = require('../../../src/application/errors/ValidationError');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

function validData(overrides = {}) {
    return {
        name: 'Mozzarella',
        description: 'Queijo mozzarella',
        categoryCode: 'category-1',
        allergenCodes: ['allergen-1'],
        isSellable: false,
        sellingInformation: null,
        stockInformation: null,
        pizzaComponentTypeCode: 'cheese-type',
        ...overrides
    };
}

function setup() {
    const repository = {
        saved: null,

        async create(product) {
            this.saved = product;
            return product;
        }
    };

    const validator = {
        calls: 0,

        async validate() {
            this.calls++;
        }
    };

    const service = new CreateProductService(
        repository,
        validator,
        () => 'product-1'
    );

    return { repository, validator, service };
}

test('creates a product with a generated ID', async () => {
    const { repository, validator, service } = setup();

    const result = await service.execute(validData());

    assert.equal(result.id, 'product-1');
    assert.equal(result.name, 'Mozzarella');
    assert.equal(repository.saved, result);
    assert.equal(validator.calls, 1);
});

test('creates a product with default optional values', async () => {
    const { service } = setup();

    const result = await service.execute({
        name: 'Água',
        description: 'Água mineral',
        categoryCode: 'drinks',
        isSellable: true,
        sellingInformation: { price: 1.5 }
    });

    assert.equal(result.isSellable, true);
    assert.equal(result.pizzaComponentTypeCode, null);
    assert.deepEqual(result.allergenCodes, []);
    assert.equal(result.active, true);
    assert.equal(result.stockInformation, null);
});

test('rejects invalid input with ValidationError', async () => {
    const { service } = setup();

    for (const value of [null, [], 'invalid']) {
        await assert.rejects(
            () => service.execute(value),
            ValidationError
        );
    }
});

test('rejects unsupported fields with ValidationError', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute({
            ...validData(),
            active: false
        }),
        ValidationError
    );
});

test('rejects missing required fields with DomainValidationError', async () => {
    const { repository, service } = setup();

    await assert.rejects(
        () => service.execute({ name: 'Mozzarella' }),
        DomainValidationError
    );

    assert.equal(repository.saved, null);
});

test('rejects duplicate allergens with DomainValidationError', async () => {
    const { repository, service } = setup();

    await assert.rejects(
        () => service.execute(validData({
            allergenCodes: ['milk', 'milk']
        })),
        DomainValidationError
    );

    assert.equal(repository.saved, null);
});

test('does not persist when reference validation fails', async () => {
    const { repository } = setup();

    const validator = {
        async validate() {
            throw new ValidationError('Unknown category.');
        }
    };

    const service = new CreateProductService(
        repository,
        validator,
        () => 'product-1'
    );

    await assert.rejects(
        () => service.execute(validData()),
        ValidationError
    );

    assert.equal(repository.saved, null);
});

test('propagates unexpected repository errors', async () => {
    const repository = {
        async create() {
            throw new Error('Database unavailable.');
        }
    };

    const validator = {
        async validate() { }
    };

    const service = new CreateProductService(
        repository,
        validator,
        () => 'product-1'
    );

    await assert.rejects(
        () => service.execute(validData()),
        /Database unavailable/
    );
});

test('creates a product with the measurement unit chosen on the products page', async () => {
    const { service } = setup();

    const result = await service.execute(validData({
        measurementUnit: 'G'
    }));

    assert.equal(result.measurementUnit, 'G');
});