const Product = require('../../src/domain/product/Product');
const PizzaSize = require('../../src/domain/pizzaSize/PizzaSize');
const PizzaComponentType = require('../../src/domain/pizzaComponentType/PizzaComponentType');
const Allergen = require('../../src/domain/allergen/Allergen');
const CatalogueEntryAssembler = require('../../src/application/catalogue/CatalogueEntryAssembler');
const GetDefaultPizzaConfigurationService = require(
    '../../src/application/predefinedPizza/GetDefaultPizzaConfigurationService'
);
const GetAvailablePizzaSizesService = require(
    '../../src/application/predefinedPizza/GetAvailablePizzaSizesService'
);

const SIZES = {
    small: new PizzaSize({ code: 'SMALL', name: 'Small' }),
    large: new PizzaSize({ code: 'LARGE', name: 'Large' })
};

const TYPES = [
    new PizzaComponentType({ code: 'BASE_DOUGH', name: 'Base Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 1 }),
    new PizzaComponentType({ code: 'BASE_SAUCE', name: 'Base Sauce', assemblyOrder: 2, minComponents: 0, maxComponents: 1 }),
    new PizzaComponentType({ code: 'CHEESE', name: 'Cheese', assemblyOrder: 3, minComponents: 0, maxComponents: 1 })
];

const ALLERGENS = [
    new Allergen({ code: 'GLUTEN', name: 'Glúten' }),
    new Allergen({ code: 'MILK', name: 'Leite' })
];

// Components of a Margherita:
// - Small: 1.50 + 0.80 + 1.20 = 3.50 (mozzarella has enough stock)
// - Large: not available (mozzarella needs 2 stock units and only has 1)
function makeComponents() {
    return [
        new Product({
            id: 'dough',
            name: 'Base Dough',
            description: 'Traditional dough',
            categoryCode: 'category-ingredients',
            allergenCodes: ['GLUTEN'],
            pizzaComponentTypeCode: 'BASE_DOUGH',
            componentSizeConfigurations: [
                { pizzaSizeCode: SIZES.small.code, price: 1.5 },
                { pizzaSizeCode: SIZES.large.code, price: 2.5 }
            ]
        }),
        new Product({
            id: 'mozzarella',
            name: 'Mozzarella',
            description: 'Mozzarella cheese',
            categoryCode: 'category-ingredients',
            allergenCodes: ['MILK'],
            pizzaComponentTypeCode: 'CHEESE',
            stockInformation: { stockUnits: 1 },
            componentSizeConfigurations: [
                { pizzaSizeCode: SIZES.small.code, price: 1.2, stockUnitsConsumed: 1 },
                { pizzaSizeCode: SIZES.large.code, price: 2, stockUnitsConsumed: 2 }
            ]
        }),
        new Product({
            id: 'tomato',
            name: 'Tomato Sauce',
            description: 'Tomato sauce',
            categoryCode: 'category-ingredients',
            pizzaComponentTypeCode: 'BASE_SAUCE',
            componentSizeConfigurations: [
                { pizzaSizeCode: SIZES.small.code, price: 0.8 },
                { pizzaSizeCode: SIZES.large.code, price: 1 }
            ]
        })
    ];
}

function makePredefinedPizza(overrides = {}) {
    return new Product({
        id: 'margherita',
        name: 'Margherita',
        description: 'Tomato, mozzarella and basil',
        categoryCode: 'category-pizzas',
        isSellable: true,
        defaultPizzaConfiguration: {
            components: ['dough', 'mozzarella', 'tomato']
        },
        ...overrides
    });
}

function makeBeverage(overrides = {}) {
    return new Product({
        id: 'cola',
        name: 'Cola',
        description: 'Soft drink, 330 ml',
        categoryCode: 'category-beverages',
        isSellable: true,
        sellingInformation: { price: 2 },
        ...overrides
    });
}

function makeRepositories(products) {
    const byId = new Map(products.map(product => [product.id, product]));

    const categories = new Map([
        ['category-pizzas', { code: 'category-pizzas', name: 'Pizzas' }],
        ['category-beverages', { code: 'category-beverages', name: 'Beverages' }]
    ]);

    return {
        productRepository: {
            findById: async id => byId.get(id) ?? null,
            findByIds: async ids => ids.map(id => byId.get(id)).filter(Boolean)
        },
        productCategoryRepository: {
            search: async () => [...categories.values()]
        },
        allergenRepository: {
            search: async () => ALLERGENS
        },
        pizzaSizeRepository: {
            search: async () => Object.values(SIZES)
        },
        pizzaComponentTypeRepository: {
            search: async () => TYPES
        }
    };
}

function makeAssembler(products) {
    const repositories = makeRepositories(products);

    return new CatalogueEntryAssembler({
        productRepository: repositories.productRepository,
        productCategoryRepository: repositories.productCategoryRepository,
        allergenRepository: repositories.allergenRepository,
        pizzaSizeRepository: repositories.pizzaSizeRepository,
        pizzaComponentTypeRepository: repositories.pizzaComponentTypeRepository,
        getDefaultPizzaConfigurationService:
            new GetDefaultPizzaConfigurationService(
                repositories.productRepository,
                repositories.pizzaComponentTypeRepository
            ),
        getAvailablePizzaSizesService:
            new GetAvailablePizzaSizesService(
                repositories.productRepository,
                repositories.pizzaSizeRepository
            )
    });
}

module.exports = {
    SIZES,
    makeComponents,
    makePredefinedPizza,
    makeBeverage,
    makeAssembler
};