const Product = require('../../src/domain/product/Product');
const PizzaComponentType = require('../../src/domain/pizzaComponentType/PizzaComponentType');
const PizzaSize = require('../../src/domain/pizzaSize/PizzaSize');

const TYPES = {
    dough: new PizzaComponentType({
        code: 'BASE_DOUGH', name: 'Base Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 1
    }),
    sauce: new PizzaComponentType({
        code: 'BASE_SAUCE', name: 'Base Sauce', assemblyOrder: 2, minComponents: 0, maxComponents: 1
    }),
    cheese: new PizzaComponentType({
        code: 'CHEESE', name: 'Cheese', assemblyOrder: 3, minComponents: 0, maxComponents: 1
    }),
    topping: new PizzaComponentType({
        code: 'TOPPING', name: 'Topping', assemblyOrder: 4, minComponents: 0, maxComponents: null
    })
};

const SIZES = {
    small: new PizzaSize({ code: 'SMALL', name: 'Small' }),
    large: new PizzaSize({ code: 'LARGE', name: 'Large' })
};

function makeComponent(id, type, overrides = {}) {
    return new Product({
        id,
        name: id,
        description: `${id} description`,
        categoryCode: 'category-1',
        pizzaComponentTypeCode: type.code,
        ...overrides
    });
}

function makePredefinedPizza(components, overrides = {}) {
    return new Product({
        id: 'pizza-1',
        name: 'Margherita',
        description: 'Tomato, mozzarella and basil',
        categoryCode: 'category-1',
        isSellable: true,
        defaultPizzaConfiguration: { components },
        ...overrides
    });
}

function makeProductRepository(products) {
    const byId = new Map(products.map(product => [product.id, product]));

    return {
        async findById(id) {
            return byId.get(id) ?? null;
        },
        async findByIds(ids) {
            return ids.map(id => byId.get(id)).filter(Boolean);
        },
        async create(product) {
            byId.set(product.id, product);
            return product;
        },
        async update(product) {
            byId.set(product.id, product);
            return product;
        }
    };
}

function makeComponentTypeRepository(types = Object.values(TYPES)) {
    return {
        async search() {
            return types;
        }
    };
}

module.exports = {
    TYPES,
    SIZES,
    makeComponent,
    makePredefinedPizza,
    makeProductRepository,
    makeComponentTypeRepository
};
