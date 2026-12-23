
const { test } = require('node:test');
const assert = require('node:assert/strict');

const Product = require('../../../src/domain/product/Product');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

function productData(overrides = {}) {
    return {
        id: 'product-1',
        name: 'Mozzarella',
        description: 'Mozzarella cheese',
        categoryCode: 'category-1',
        allergenCodes: ['allergen-1'],
        isSellable: false,
        sellingInformation: null,
        stockInformation: null,
        pizzaComponentTypeCode: 'cheese-type',
        active: true,
        defaultPizzaConfiguration: null,
        ...overrides
    };
}

function predefinedPizzaData(overrides = {}) {
    return productData({
        name: 'Margherita',
        description: 'Predefined Margherita pizza',
        isSellable: true,
        sellingInformation: null,
        pizzaComponentTypeCode: null,
        defaultPizzaConfiguration: {
            components: ['dough-1']
        },
        ...overrides
    });
}

test('creates a valid product', () => {
    const product = new Product(productData());

    assert.equal(product.id, 'product-1');
    assert.equal(product.name, 'Mozzarella');
    assert.equal(product.description, 'Mozzarella cheese');
    assert.equal(product.categoryCode, 'category-1');
    assert.deepEqual(product.allergenCodes, ['allergen-1']);
    assert.equal(product.pizzaComponentTypeCode, 'cheese-type');
    assert.equal(product.active, true);
});

test('creates a product with default optional values when a valid type is provided', () => {
    const product = new Product({
        id: 'product-1',
        name: 'Mozzarella',
        description: 'Mozzarella cheese',
        categoryCode: 'category-1',
        pizzaComponentTypeCode: 'cheese-type'
    });

    assert.deepEqual(product.allergenCodes, []);
    assert.equal(product.isSellable, false);
    assert.equal(product.sellingInformation, null);
    assert.equal(product.stockInformation, null);
    assert.equal(product.pizzaComponentTypeCode, 'cheese-type');
    assert.equal(product.active, true);
});

test('rejects a product without a sellable or pizza component type', () => {
    assert.throws(
        () => new Product(productData({
            isSellable: false,
            pizzaComponentTypeCode: null
        })),
        {
            name: 'DomainValidationError',
            message: 'A product must be sellable, a pizza component, or both.'
        }
    );
});

test('rejects a product that is exclusively stock-controlled', () => {
    assert.throws(
        () => new Product(productData({
            isSellable: false,
            pizzaComponentTypeCode: null,
            stockInformation: { stockUnits: 20 }
        })),
        {
            name: 'DomainValidationError',
            message: 'A product must be sellable, a pizza component, or both.'
        }
    );
});

test('trims product identifiers and required text', () => {
    const product = new Product(productData({
        id: '  product-1  ',
        name: '  Mozzarella  ',
        description: '  Mozzarella cheese  ',
        categoryCode: '  category-1  '
    }));

    assert.equal(product.id, 'product-1');
    assert.equal(product.name, 'Mozzarella');
    assert.equal(product.description, 'Mozzarella cheese');
    assert.equal(product.categoryCode, 'category-1');
});

test('rejects missing or invalid product ID', () => {
    for (const id of [undefined, null, '', '   ', 123]) {
        assert.throws(
            () => new Product(productData({ id })),
            {
                name: 'DomainValidationError',
                message: 'Product id is required.'
            }
        );
    }
});

test('rejects missing required fields', () => {
    const cases = [
        {
            changes: { name: '' },
            message: 'Product name is required.'
        },
        {
            changes: { description: '' },
            message: 'Product description is required.'
        },
        {
            changes: { categoryCode: '' },
            message: 'Product category is required.'
        }
    ];

    for (const { changes, message } of cases) {
        assert.throws(
            () => new Product(productData(changes)),
            {
                name: 'DomainValidationError',
                message
            }
        );
    }
});

test('rejects invalid allergen identifiers', () => {
    assert.throws(
        () => new Product(productData({
            allergenCodes: 'milk'
        })),
        {
            name: 'DomainValidationError',
            message: 'Allergen identifiers must be an array.'
        }
    );

    assert.throws(
        () => new Product(productData({
            allergenCodes: ['']
        })),
        {
            name: 'DomainValidationError',
            message: 'Allergen identifier is required.'
        }
    );
});

test('rejects duplicate allergens', () => {
    assert.throws(
        () => new Product(productData({
            allergenCodes: ['milk', 'milk']
        })),
        {
            name: 'DomainValidationError',
            message: 'Duplicate allergens are not allowed.'
        }
    );
});

test('rejects invalid boolean flags', () => {
    assert.throws(
        () => new Product(productData({
            isSellable: 'true'
        })),
        DomainValidationError
    );

    assert.throws(
        () => new Product(productData({
            active: 'false'
        })),
        DomainValidationError
    );
});

test('rejects invalid pizza component type', () => {
    assert.throws(
        () => new Product(productData({
            pizzaComponentTypeCode: ''
        })),
        {
            name: 'DomainValidationError',
            message: 'Pizza component type is required.'
        }
    );
});

test('allows a pizza component that is not sellable', () => {
    const product = new Product(productData());

    assert.equal(product.isSellable, false);
    assert.equal(product.pizzaComponentTypeCode, 'cheese-type');
    assert.equal(product.sellingInformation, null);
});

test('allows a sellable product that is not a pizza component', () => {
    const product = new Product(productData({
        isSellable: true,
        sellingInformation: { price: 5.5 },
        pizzaComponentTypeCode: null
    }));

    assert.equal(product.isSellable, true);
    assert.equal(product.pizzaComponentTypeCode, null);
    assert.equal(product.sellingInformation.price, 5.5);
});

test('allows a product to be both sellable and a pizza component', () => {
    const product = new Product(productData({
        isSellable: true,
        sellingInformation: { price: 5.5 }
    }));

    assert.equal(product.isSellable, true);
    assert.equal(product.pizzaComponentTypeCode, 'cheese-type');
    assert.equal(product.sellingInformation.price, 5.5);
});

test('rejects a directly sellable product without selling information', () => {
    assert.throws(
        () => new Product(productData({
            isSellable: true,
            sellingInformation: null
        })),
        {
            name: 'DomainValidationError',
            message: 'Directly sellable product requires selling information.'
        }
    );
});

test('rejects selling information for a non-sellable product', () => {
    assert.throws(
        () => new Product(productData({
            isSellable: false,
            sellingInformation: { price: 5 }
        })),
        {
            name: 'DomainValidationError',
            message: 'Non-sellable product cannot have selling information.'
        }
    );
});

test('allows stock information independently of the product type', () => {
    const component = new Product(productData({
        stockInformation: { stockUnits: 20 }
    }));

    const sellable = new Product(productData({
        isSellable: true,
        sellingInformation: { price: 5 },
        pizzaComponentTypeCode: null,
        stockInformation: { stockUnits: 10 }
    }));

    assert.equal(component.stockInformation.stockUnits.value, 20);
    assert.equal(sellable.stockInformation.stockUnits.value, 10);
});

test('allows a predefined pizza without a fixed selling price', () => {
    const product = new Product(predefinedPizzaData());

    assert.equal(product.isSellable, true);
    assert.equal(product.isPredefinedPizza, true);
    assert.equal(product.sellingInformation, null);
    assert.equal(product.pizzaComponentTypeCode, null);
    assert.notEqual(product.defaultPizzaConfiguration, null);
});

test('rejects a non-sellable predefined pizza', () => {
    assert.throws(
        () => new Product(predefinedPizzaData({
            isSellable: false
        })),
        {
            name: 'DomainValidationError',
            message: 'Predefined pizza must be sellable.'
        }
    );
});

test('rejects a fixed selling price for a predefined pizza', () => {
    assert.throws(
        () => new Product(predefinedPizzaData({
            sellingInformation: { price: 10 }
        })),
        {
            name: 'DomainValidationError',
            message: 'Predefined pizza cannot have a fixed selling price.'
        }
    );
});

test('rejects a predefined pizza designated as a pizza component', () => {
    assert.throws(
        () => new Product(predefinedPizzaData({
            pizzaComponentTypeCode: 'cheese-type'
        })),
        {
            name: 'DomainValidationError',
            message: 'A predefined pizza cannot be a pizza component.'
        }
    );
});

test('rejects a stock-controlled predefined pizza', () => {
    assert.throws(
        () => new Product(predefinedPizzaData({
            stockInformation: { stockUnits: 10 }
        })),
        {
            name: 'DomainValidationError',
            message: 'A predefined pizza cannot be stock-controlled.'
        }
    );
});

test('rejects enabling stock control for a predefined pizza', () => {
    const product = new Product(predefinedPizzaData());

    assert.throws(
        () => product.update({
            stockInformation: { stockUnits: 10 }
        }),
        {
            name: 'DomainValidationError',
            message: 'A predefined pizza cannot be stock-controlled.'
        }
    );

    assert.equal(product.stockInformation, null);
});

test('rejects removing the only product type during update', () => {
    const product = new Product(productData());

    assert.throws(
        () => product.update({
            pizzaComponentTypeCode: null
        }),
        {
            name: 'DomainValidationError',
            message: 'A product must be sellable, a pizza component, or both.'
        }
    );

    assert.equal(product.pizzaComponentTypeCode, 'cheese-type');
});

test('allows changing from pizza component to sellable in one update', () => {
    const product = new Product(productData());

    product.update({
        isSellable: true,
        sellingInformation: { price: 5 },
        pizzaComponentTypeCode: null
    });

    assert.equal(product.isSellable, true);
    assert.equal(product.pizzaComponentTypeCode, null);
    assert.equal(product.sellingInformation.price, 5);
});

test('rejects assigning a pizza component type to a predefined pizza', () => {
    const product = new Product(predefinedPizzaData());

    assert.throws(
        () => product.update({
            pizzaComponentTypeCode: 'cheese-type'
        }),
        {
            name: 'DomainValidationError',
            message: 'A predefined pizza cannot be a pizza component.'
        }
    );

    assert.equal(product.pizzaComponentTypeCode, null);
});

test('updates product information', () => {
    const product = new Product(productData());

    product.update({
        name: 'Premium Mozzarella',
        description: 'New description',
        categoryCode: 'category-2'
    });

    assert.equal(product.name, 'Premium Mozzarella');
    assert.equal(product.description, 'New description');
    assert.equal(product.categoryCode, 'category-2');
});

test('preserves unchanged fields during update', () => {
    const product = new Product(productData());

    product.update({ name: 'New name' });

    assert.equal(product.description, 'Mozzarella cheese');
    assert.equal(product.categoryCode, 'category-1');
    assert.deepEqual(product.allergenCodes, ['allergen-1']);
});

test('rejects invalid updates', () => {
    const product = new Product(productData());

    assert.throws(
        () => product.update({ name: '' }),
        {
            name: 'DomainValidationError',
            message: 'Product name is required.'
        }
    );

    assert.equal(product.name, 'Mozzarella');
});

test('does not partially update product when validation fails', () => {
    const product = new Product(productData());

    assert.throws(
        () => product.update({
            name: 'New name',
            categoryCode: ''
        }),
        DomainValidationError
    );

    assert.equal(product.name, 'Mozzarella');
    assert.equal(product.categoryCode, 'category-1');
});

test('deactivates a product without deleting its information', () => {
    const product = new Product(productData());

    product.deactivate();

    assert.equal(product.active, false);
    assert.equal(product.id, 'product-1');
    assert.equal(product.name, 'Mozzarella');
    assert.equal(product.categoryCode, 'category-1');
});

test('reactivates a deactivated product', () => {
    const product = new Product(productData());

    product.deactivate();
    product.activate();

    assert.equal(product.active, true);
    assert.equal(product.id, 'product-1');
});

test('serializes product information to JSON', () => {
    const product = new Product(productData({
        isSellable: true,
        sellingInformation: { price: 8.5 },
        stockInformation: { stockUnits: 10 }
    }));

    const json = product.toJSON();

    assert.equal(json.id, 'product-1');
    assert.equal(json.name, 'Mozzarella');
    assert.equal(json.sellingInformation.price, 8.5);
    assert.equal(json.stockInformation.stockUnits, 10);
    assert.equal(json.active, true);
});

test('returns a copy of the allergen identifiers in its state', () => {
    const product = new Product(productData());

    const state = product.toState();
    state.allergenCodes.push('allergen-2');

    assert.deepEqual(product.allergenCodes, ['allergen-1']);
});
