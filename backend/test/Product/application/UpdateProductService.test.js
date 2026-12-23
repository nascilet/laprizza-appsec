const { test } = require('node:test');
const assert = require('node:assert/strict');

const UpdateProductService = require('../../../src/application/product/UpdateProductService');
const ValidationError = require('../../../src/application/errors/ValidationError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

function existingProduct(overrides = {}) {
    const state = {
        name: 'Mozzarella',
        description: 'Queijo mozzarella',
        categoryCode: 'category-1',
        allergenCodes: ['allergen-1'],
        isSellable: false,
        sellingInformation: null,
        stockInformation: null,
        pizzaComponentTypeCode: 'cheese-type',
        active: true,
        ...overrides
    };

    return {
        id: 'product-1',
        active: state.active,
        get stockInformation() { return state.stockInformation; },
        get pizzaComponentTypeCode() { return state.pizzaComponentTypeCode; },
        defaultPizzaConfiguration: null,

        toJSON() {
            return { id: this.id, ...state };
        }
    };
}

function setup(product = existingProduct()) {
    const repository = {
        updatedProduct: null,
        updateOptions: null,
        async isUsedInDefaultPizzaConfiguration() { return false; },
        async isUsedInRecipe() { return false; },

        async findById(id) {
            return id === 'product-1' ? product : null;
        },

        async update(value, options) {
            this.updatedProduct = value;
            this.updateOptions = options;
            return value;
        }
    };

    const validator = {
        calls: 0,

        async validate() {
            this.calls++;
        }
    };

    return {
        repository,
        validator,
        service: new UpdateProductService(repository, validator)
    };
}

test('updates the name of an existing product', async () => {
    const { repository, validator, service } = setup();

    const result = await service.execute('product-1', {
        name: 'Mozzarella Premium'
    });

    assert.equal(result.name, 'Mozzarella Premium');
    assert.equal(repository.updatedProduct.name, 'Mozzarella Premium');
    assert.equal(validator.calls, 1);
});

test('allows changing the pizza component type', async () => {
    const { validator, service } = setup();

    const result = await service.execute('product-1', {
        pizzaComponentTypeCode: 'sauce-type'
    });

    assert.equal(result.pizzaComponentTypeCode, 'sauce-type');
    assert.equal(validator.calls, 1);
});

test('rejects invalid update containers', async () => {
    const { service } = setup();

    for (const value of [null, [], 'invalid']) {
        await assert.rejects(
            () => service.execute('product-1', value),
            ValidationError
        );
    }
});

test('rejects an empty update', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute('product-1', {}),
        ValidationError
    );
});

test('rejects unsupported fields', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute('product-1', {
            active: false
        }),
        ValidationError
    );
});

test('throws NotFoundError for a missing product', async () => {
    const { service } = setup();

    await assert.rejects(
        () => service.execute('missing-product', {
            name: 'New name'
        }),
        NotFoundError
    );
});

test('validates references before updating', async () => {
    const { repository, validator, service } = setup();

    await service.execute('product-1', {
        categoryCode: 'category-2'
    });

    assert.equal(validator.calls, 1);
    assert.equal(
        repository.updatedProduct.categoryCode,
        'category-2'
    );
});

test('rejects invalid references without persisting', async () => {
    const { repository } = setup();

    const validator = {
        async validate() {
            throw new ValidationError('Invalid product reference.');
        }
    };

    const service = new UpdateProductService(repository, validator);

    await assert.rejects(
        () => service.execute('product-1', {
            categoryCode: 'invalid-category'
        }),
        ValidationError
    );

    assert.equal(repository.updatedProduct, null);
});

test('rejects updates that violate domain invariants', async () => {
    const { repository, service } = setup();

    await assert.rejects(
        () => service.execute('product-1', {
            allergenCodes: ['milk', 'milk']
        }),
        DomainValidationError
    );

    assert.equal(repository.updatedProduct, null);
});

test('propagates unexpected repository errors', async () => {
    const product = existingProduct();

    const repository = {
        async findById() {
            return product;
        },

        async update() {
            throw new Error('Database unavailable.');
        }
    };

    const validator = { async validate() {} };
    const service = new UpdateProductService(repository, validator);

    await assert.rejects(
        () => service.execute('product-1', {
            name: 'New name'
        }),
        /Database unavailable/
    );
});


test('enables stock control with an initial quantity', async () => {
    const { repository, service } = setup(existingProduct({ stockInformation: null }));
    const result = await service.execute('product-1', {
        stockInformation: { stockUnits: 12 }
    });
    assert.equal(result.stockInformation.stockUnits.value, 12);
    assert.deepEqual(repository.updateOptions, { stockTransition: 'enable' });
});

test('disables stock control on an existing controlled product', async () => {
    const { repository, service } = setup(existingProduct({
        stockInformation: { stockUnits: 12 }
    }));
    const result = await service.execute('product-1', { stockInformation: null });
    assert.equal(result.stockInformation, null);
    assert.deepEqual(repository.updateOptions, { stockTransition: 'disable' });
});

test('rejects direct stock changes for an already controlled product', async () => {
    const { repository, validator, service } = setup(existingProduct({
        stockInformation: { stockUnits: 12 }
    }));
    await assert.rejects(
        () => service.execute('product-1', {
            stockInformation: { stockUnits: 99 }
        }),
        ValidationError
    );
    assert.equal(repository.updatedProduct, null);
    assert.equal(validator.calls, 0);
});

test('allows updating other fields while preserving controlled stock', async () => {
    const { repository, service } = setup(existingProduct({
        stockInformation: { stockUnits: 12 }
    }));
    const result = await service.execute('product-1', { name: 'New mozzarella' });
    assert.equal(result.name, 'New mozzarella');
    assert.equal(result.stockInformation.stockUnits.value, 12);
    assert.deepEqual(repository.updateOptions, { stockTransition: 'none' });
});

test('rejects invalid initial stock without persisting', async () => {
    const { repository, service } = setup(existingProduct({ stockInformation: null }));
    await assert.rejects(
        () => service.execute('product-1', {
            stockInformation: { stockUnits: -1 }
        }),
        DomainValidationError
    );
    assert.equal(repository.updatedProduct, null);
});

test('rejects removal of pizza-component role when used in a default pizza', async () => {
    const { repository, service } = setup(
        existingProduct({
            isSellable: true,
            sellingInformation: { price: 2.5 }
        })
    );

    repository.isUsedInDefaultPizzaConfiguration = async () => true;

    await assert.rejects(
        () => service.execute('product-1', {
            pizzaComponentTypeCode: null
        }),
        /predefined pizza default configuration/
    );

    assert.equal(repository.updatedProduct, null);
});

test('rejects removal of pizza-component role when used as a recipe ingredient', async () => {
    const { repository, service } = setup(
        existingProduct({
            isSellable: true,
            sellingInformation: { price: 2.5 }
        })
    );

    repository.isUsedInRecipe = async () => true;

    await assert.rejects(
        () => service.execute('product-1', {
            pizzaComponentTypeCode: null
        }),
        /ingredient of a recipe/
    );

    assert.equal(repository.updatedProduct, null);
});

// A sellable pizza component (e.g. Mozzarella sold as an extra) with sizes
// already configured before stock control was enabled.
function mozzarellaWithSizes() {
    return existingProduct({
        isSellable: true,
        sellingInformation: { price: 1.5, stockUnitsConsumed: null },
        componentSizeConfigurations: [
            { pizzaSizeCode: 'small', price: 1, stockUnitsConsumed: null },
            { pizzaSizeCode: 'medium', price: 1.5, stockUnitsConsumed: null },
            { pizzaSizeCode: 'large', price: 2, stockUnitsConsumed: null }
        ]
    });
}

test('enables stock control with the stock consumed per sale and per pizza size in one update', async () => {
    const { repository, service } = setup(mozzarellaWithSizes());

    const updated = await service.execute('product-1', {
        stockInformation: { stockUnits: 50 },
        sellingInformation: { price: 1.5, stockUnitsConsumed: 1 },
        componentSizeStockUnits: [
            { pizzaSizeCode: 'small', stockUnitsConsumed: 1 },
            { pizzaSizeCode: 'medium', stockUnitsConsumed: 2 },
            { pizzaSizeCode: 'large', stockUnitsConsumed: 3 }
        ]
    });

    const json = updated.toJSON();
    assert.equal(json.stockInformation.stockUnits, 50);
    assert.equal(json.sellingInformation.stockUnitsConsumed, 1);
    assert.deepEqual(
        json.componentSizeConfigurations.map(configuration => [configuration.pizzaSizeCode, configuration.stockUnitsConsumed]),
        [['small', 1], ['medium', 2], ['large', 3]]
    );
    // The prices of the sizes are kept.
    assert.deepEqual(json.componentSizeConfigurations.map(configuration => configuration.price), [1, 1.5, 2]);
    assert.equal(repository.updateOptions.stockTransition, 'enable');
});

test('still requires the stock consumed in every pizza size when stock control starts', async () => {
    const { service } = setup(mozzarellaWithSizes());

    await assert.rejects(
        service.execute('product-1', {
            stockInformation: { stockUnits: 50 },
            componentSizeStockUnits: [{ pizzaSizeCode: 'small', stockUnitsConsumed: 1 }]
        }),
        DomainValidationError
    );
});

test('rejects stock units per pizza size for a product without stock control', async () => {
    const { service } = setup(mozzarellaWithSizes());

    await assert.rejects(
        service.execute('product-1', {
            componentSizeStockUnits: [{ pizzaSizeCode: 'small', stockUnitsConsumed: 1 }]
        }),
        ValidationError
    );
});

test('rejects stock units for a pizza size the product is not configured for', async () => {
    const { service } = setup(mozzarellaWithSizes());

    await assert.rejects(
        service.execute('product-1', {
            stockInformation: { stockUnits: 50 },
            componentSizeStockUnits: [{ pizzaSizeCode: 'family', stockUnitsConsumed: 4 }]
        }),
        ValidationError
    );
});
