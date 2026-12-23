'use strict';

const { randomUUID } = require('node:crypto');

const Product = require('../../domain/product/Product');

const ProductModel = require('../database/models/ProductModel');
const ProductCategoryModel = require('../database/models/ProductCategoryModel');
const AllergenModel = require('../database/models/AllergenModel');
const PizzaSizeModel = require('../database/models/PizzaSizeModel');
const PizzaComponentTypeModel = require('../database/models/PizzaComponentTypeModel');

const BootstrapRunner = require('./BootstrapRunner');

// Demonstration catalogue: raw materials, internally produced and purchased
// aggregates (with recipes for the BOM), pizza components with size
// configurations, directly sold products and predefined pizzas.
// Runs after allergens, categories, pizza sizes and component types.
const BOOTSTRAP_ID = 'products-v1-demo-catalogue';

const COLLATION = {
    locale: 'en',
    strength: 2
};

// [price in EUR, stock units consumed] per pizza size name.
function sizes(small, medium, large) {
    return { Small: small, Medium: medium, Large: large };
}

// Raw materials: purchased, never offered alone, only used in recipes.
// They are pizza components (with a type but no size configuration)
// because every product must be sellable, a pizza component, or both.
const rawMaterials = [
    { name: 'Wheat Flour', description: 'Type 00 wheat flour for pizza dough. Stock in grams.', type: 'Base Dough', unit: 'G', stock: 25000, allergens: ['Gluten'] },
    { name: 'Wholemeal Flour', description: 'Stone-ground wholemeal wheat flour. Stock in grams.', type: 'Base Dough', unit: 'G', stock: 5000, allergens: ['Gluten'] },
    { name: 'Fresh Yeast', description: 'Fresh baker\'s yeast. Stock in grams.', type: 'Base Dough', unit: 'G', stock: 500 },
    { name: 'Sea Salt', description: 'Fine sea salt. Stock in grams.', type: 'Base Dough', unit: 'G', stock: 2000 },
    { name: 'Tomato Pulp', description: 'Peeled Italian tomato pulp for the house sauce. Stock in grams.', type: 'Base Sauce', unit: 'G', stock: 10000 }
];

// Pizza components offered in pizzas. `recipe` makes the product an
// internally produced aggregate (quantities in the ingredient's stock units,
// per one stock unit of the aggregate).
const pizzaComponents = [
    // Toppings first: Olive Oil and Dried Oregano are also recipe ingredients.
    { name: 'Olive Oil', description: 'Extra virgin olive oil. Stock in millilitres.', type: 'Topping', unit: 'ML', stock: 5000, sizes: sizes([0.30, 5], [0.40, 8], [0.50, 10]) },
    { name: 'Dried Oregano', description: 'Dried Mediterranean oregano. Stock in grams.', type: 'Topping', unit: 'G', stock: 500, sizes: sizes([0.20, 1], [0.20, 1], [0.30, 2]) },

    // Base doughs. One stock unit of dough is a 100 g portion.
    {
        name: 'Traditional Dough',
        description: 'House wheat dough, fermented for 48 hours. One stock unit is a 100 g portion.',
        type: 'Base Dough', unit: 'UNIT', stock: 40, allergens: ['Gluten'],
        sizes: sizes([6.50, 2], [8.50, 3], [10.50, 4]),
        recipe: { 'Wheat Flour': 60, 'Olive Oil': 3, 'Sea Salt': 2, 'Fresh Yeast': 1 }
    },
    {
        name: 'Wholemeal Dough',
        description: 'Wholemeal wheat dough. One stock unit is a 100 g portion.',
        type: 'Base Dough', unit: 'UNIT', stock: 10, allergens: ['Gluten'],
        sizes: sizes([7.00, 2], [9.00, 3], [11.00, 4]),
        recipe: { 'Wholemeal Flour': 60, 'Olive Oil': 3, 'Sea Salt': 2, 'Fresh Yeast': 1 }
    },
    {
        name: 'Gluten-Free Dough',
        description: 'Certified gluten-free dough, bought ready-made. One stock unit is a 100 g portion.',
        type: 'Base Dough', unit: 'UNIT', stock: 6, purchased: true,
        sizes: sizes([8.00, 2], [10.00, 3], [12.00, 4])
    },

    // Base sauces. One stock unit of the house sauce is a 50 ml portion.
    {
        name: 'Tomato Sauce',
        description: 'House tomato sauce with olive oil and oregano. One stock unit is a 50 ml portion.',
        type: 'Base Sauce', unit: 'UNIT', stock: 30,
        sizes: sizes([0.80, 2], [1.00, 3], [1.30, 4]),
        recipe: { 'Tomato Pulp': 45, 'Olive Oil': 3, 'Sea Salt': 1, 'Dried Oregano': 1 }
    },
    { name: 'White Cream Sauce', description: 'Cream and parmesan white sauce. Stock in millilitres.', type: 'Base Sauce', unit: 'ML', stock: 3000, allergens: ['Milk'], purchased: true, sizes: sizes([1.20, 60], [1.50, 90], [1.90, 120]) },
    { name: 'Basil Pesto', description: 'Genovese basil pesto with cashews and parmesan. Stock in millilitres.', type: 'Base Sauce', unit: 'ML', stock: 1000, allergens: ['Milk', 'Tree Nuts'], purchased: true, sizes: sizes([1.50, 40], [2.00, 60], [2.50, 80]) },

    // Cheeses (a pizza has at most one Cheese component).
    { name: 'Mozzarella', description: 'Fior di latte mozzarella. Stock in grams.', type: 'Cheese', unit: 'G', stock: 8000, allergens: ['Milk'], purchased: true, sizes: sizes([1.50, 80], [2.00, 120], [2.50, 160]) },
    { name: 'Buffalo Mozzarella', description: 'Mozzarella di bufala campana. Stock in grams.', type: 'Cheese', unit: 'G', stock: 2000, allergens: ['Milk'], purchased: true, sizes: sizes([2.80, 80], [3.50, 120], [4.20, 160]) },
    { name: 'Vegan Cheese', description: 'Plant-based soy cheese. Stock in grams.', type: 'Cheese', unit: 'G', stock: 1500, allergens: ['Soy'], purchased: true, sizes: sizes([2.20, 80], [2.80, 120], [3.40, 160]) },

    // Toppings.
    { name: 'Ham', description: 'Cooked ham. Stock in grams.', type: 'Topping', unit: 'G', stock: 3000, sizes: sizes([1.50, 40], [2.00, 60], [2.50, 80]) },
    { name: 'Pepperoni', description: 'Spicy cured pepperoni. Stock in grams.', type: 'Topping', unit: 'G', stock: 2500, sizes: sizes([1.70, 40], [2.30, 60], [2.90, 80]) },
    { name: 'Bacon', description: 'Smoked bacon strips. Stock in grams.', type: 'Topping', unit: 'G', stock: 2000, sizes: sizes([1.70, 40], [2.30, 60], [2.90, 80]) },
    { name: 'Prosciutto', description: 'Prosciutto di Parma, added after baking. Stock in grams.', type: 'Topping', unit: 'G', stock: 1000, sizes: sizes([2.80, 30], [3.60, 45], [4.40, 60]) },
    { name: 'Tuna', description: 'Tuna in olive oil. Stock in grams.', type: 'Topping', unit: 'G', stock: 1500, allergens: ['Fish'], sizes: sizes([1.70, 40], [2.30, 60], [2.90, 80]) },
    { name: 'Anchovies', description: 'Cantabrian anchovy fillets. Stock in grams.', type: 'Topping', unit: 'G', stock: 800, allergens: ['Fish'], sizes: sizes([1.70, 15], [2.30, 20], [2.90, 30]) },
    { name: 'Prawns', description: 'Peeled prawns. Stock in grams.', type: 'Topping', unit: 'G', stock: 1000, allergens: ['Crustaceans'], sizes: sizes([3.00, 40], [4.00, 60], [5.00, 80]) },
    { name: 'Mussels', description: 'Shelled cooked mussels. Stock in grams.', type: 'Topping', unit: 'G', stock: 1000, allergens: ['Molluscs'], sizes: sizes([2.60, 40], [3.50, 60], [4.40, 80]) },
    { name: 'Squid Rings', description: 'Cleaned squid cut into rings. Stock in grams.', type: 'Topping', unit: 'G', stock: 1000, allergens: ['Molluscs'], sizes: sizes([2.40, 40], [3.20, 60], [4.00, 80]) },
    { name: 'Mushrooms', description: 'Sliced button mushrooms. Stock in grams.', type: 'Topping', unit: 'G', stock: 3000, sizes: sizes([1.20, 40], [1.60, 60], [2.00, 80]) },
    { name: 'Black Olives', description: 'Pitted black olives. Stock in grams.', type: 'Topping', unit: 'G', stock: 1500, sizes: sizes([1.20, 20], [1.60, 30], [2.00, 40]) },
    { name: 'Red Onion', description: 'Thinly sliced red onion. Stock in grams.', type: 'Topping', unit: 'G', stock: 2000, sizes: sizes([0.90, 30], [1.20, 45], [1.50, 60]) },
    { name: 'Green Peppers', description: 'Sliced green bell peppers. Stock in grams.', type: 'Topping', unit: 'G', stock: 2000, sizes: sizes([0.90, 30], [1.20, 45], [1.50, 60]) },
    { name: 'Cherry Tomatoes', description: 'Halved cherry tomatoes. Stock in grams.', type: 'Topping', unit: 'G', stock: 2000, sizes: sizes([1.20, 40], [1.60, 60], [2.00, 80]) },
    { name: 'Pineapple', description: 'Pineapple chunks. Stock in grams.', type: 'Topping', unit: 'G', stock: 1500, sizes: sizes([1.20, 40], [1.60, 60], [2.00, 80]) },
    { name: 'Sweetcorn', description: 'Sweetcorn kernels. Stock in grams.', type: 'Topping', unit: 'G', stock: 1000, sizes: sizes([0.90, 30], [1.20, 45], [1.50, 60]) },
    { name: 'Jalapeños', description: 'Sliced pickled jalapeño peppers. Stock in grams.', type: 'Topping', unit: 'G', stock: 500, sizes: sizes([0.90, 15], [1.20, 20], [1.50, 30]) },
    { name: 'Rocket', description: 'Fresh rocket leaves, added after baking. Stock in grams.', type: 'Topping', unit: 'G', stock: 500, sizes: sizes([0.80, 10], [1.00, 15], [1.30, 20]) },
    { name: 'Fresh Basil', description: 'Fresh basil leaves. Stock in grams.', type: 'Topping', unit: 'G', stock: 300, sizes: sizes([0.50, 2], [0.60, 3], [0.80, 4]) },
    { name: 'Walnuts', description: 'Chopped walnuts. Stock in grams.', type: 'Topping', unit: 'G', stock: 500, allergens: ['Tree Nuts'], sizes: sizes([1.50, 15], [2.00, 20], [2.50, 30]) },
    { name: 'Parmesan', description: 'Parmigiano Reggiano shavings. Stock in grams.', type: 'Topping', unit: 'G', stock: 1500, allergens: ['Milk'], sizes: sizes([1.20, 15], [1.60, 20], [2.00, 30]) },
    { name: 'Gorgonzola', description: 'Gorgonzola dolce. Stock in grams.', type: 'Topping', unit: 'G', stock: 1000, allergens: ['Milk'], sizes: sizes([1.80, 30], [2.40, 45], [3.00, 60]) },
    { name: 'Goat Cheese', description: 'Soft goat cheese. Stock in grams.', type: 'Topping', unit: 'G', stock: 800, allergens: ['Milk'], sizes: sizes([1.80, 30], [2.40, 45], [3.00, 60]) }
];

// Directly sold, stock-controlled products bought from suppliers.
// One stock unit is one item sold.
const directlySoldProducts = [
    // Beverages
    { name: 'Cola 33cl', description: 'Classic cola, 33 cl can.', category: 'Beverages', price: 2.80, stock: 48 },
    { name: 'Cola Zero 33cl', description: 'Sugar-free cola, 33 cl can.', category: 'Beverages', price: 2.80, stock: 36 },
    { name: 'Lemon Iced Tea 33cl', description: 'Lemon iced tea, 33 cl can.', category: 'Beverages', price: 2.80, stock: 24 },
    { name: 'Still Water 50cl', description: 'Natural mineral water, 50 cl bottle.', category: 'Beverages', price: 1.80, stock: 60 },
    { name: 'Sparkling Water 50cl', description: 'Sparkling mineral water, 50 cl bottle.', category: 'Beverages', price: 2.20, stock: 36 },
    { name: 'Lager Beer 33cl', description: 'Italian lager beer, 33 cl bottle.', category: 'Beverages', price: 3.50, stock: 48, allergens: ['Gluten'] },
    { name: 'Red Wine 75cl', description: 'Chianti red wine, 75 cl bottle.', category: 'Beverages', price: 18.00, stock: 12, allergens: ['Sulphites'] },

    // Starters
    { name: 'Garlic Bread', description: 'Oven-baked bread with garlic butter and parsley.', category: 'Starters', price: 5.50, stock: 20, allergens: ['Gluten', 'Milk'] },
    { name: 'Sesame Breadsticks', description: 'Crunchy breadsticks with sesame seeds.', category: 'Starters', price: 4.00, stock: 20, allergens: ['Gluten', 'Sesame'] },
    { name: 'Mozzarella Sticks', description: 'Six breaded mozzarella sticks with tomato dip.', category: 'Starters', price: 7.50, stock: 15, allergens: ['Gluten', 'Milk', 'Eggs'] },
    { name: 'Calamari Fritti', description: 'Fried squid rings with lemon mayonnaise.', category: 'Starters', price: 9.50, stock: 10, allergens: ['Molluscs', 'Gluten', 'Eggs'] },
    { name: 'Chicken Wings', description: 'Eight oven-roasted chicken wings with honey mustard sauce.', category: 'Starters', price: 8.90, stock: 12, allergens: ['Mustard', 'Celery'] },

    // Desserts
    { name: 'Tiramisu', description: 'Classic tiramisu with mascarpone and coffee.', category: 'Desserts', price: 6.50, stock: 12, allergens: ['Eggs', 'Milk', 'Gluten'] },
    { name: 'Panna Cotta', description: 'Vanilla panna cotta with red berry coulis.', category: 'Desserts', price: 5.90, stock: 12, allergens: ['Milk'] },
    { name: 'Chocolate Lava Cake', description: 'Warm chocolate cake with a molten centre.', category: 'Desserts', price: 6.50, stock: 10, allergens: ['Eggs', 'Milk', 'Gluten', 'Soy'] },
    { name: 'Pistachio Cannoli', description: 'Two Sicilian cannoli filled with ricotta and pistachio.', category: 'Desserts', price: 5.90, stock: 10, allergens: ['Gluten', 'Milk', 'Eggs', 'Tree Nuts'] },
    { name: 'Lemon Sorbet', description: 'Refreshing lemon sorbet.', category: 'Desserts', price: 4.50, stock: 15 }
];

// Predefined pizzas: price and allergens derive from the components.
const predefinedPizzas = [
    { name: 'Margherita', description: 'Tomato sauce, mozzarella, fresh basil and olive oil.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Fresh Basil', 'Olive Oil'] },
    { name: 'Pepperoni Classica', description: 'Tomato sauce, mozzarella and pepperoni.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Pepperoni'] },
    { name: 'Diavola', description: 'Tomato sauce, mozzarella, pepperoni and jalapeños.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Pepperoni', 'Jalapeños'] },
    { name: 'Prosciutto e Funghi', description: 'Tomato sauce, mozzarella, ham and mushrooms.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Ham', 'Mushrooms'] },
    { name: 'Capricciosa', description: 'Tomato sauce, mozzarella, ham, mushrooms and black olives.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Ham', 'Mushrooms', 'Black Olives'] },
    { name: 'Hawaiian', description: 'Tomato sauce, mozzarella, ham and pineapple.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Ham', 'Pineapple'] },
    { name: 'Tonno e Cipolla', description: 'Tomato sauce, mozzarella, tuna and red onion.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Tuna', 'Red Onion'] },
    { name: 'Napoletana', description: 'Tomato sauce, mozzarella, anchovies, black olives and oregano.', category: 'Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Anchovies', 'Black Olives', 'Dried Oregano'] },
    { name: 'Quattro Formaggi', description: 'White sauce with mozzarella, gorgonzola, parmesan and goat cheese.', category: 'Pizzas', components: ['Traditional Dough', 'White Cream Sauce', 'Mozzarella', 'Gorgonzola', 'Parmesan', 'Goat Cheese'] },
    { name: 'Carbonara', description: 'White sauce, mozzarella, bacon and parmesan.', category: 'Pizzas', components: ['Traditional Dough', 'White Cream Sauce', 'Mozzarella', 'Bacon', 'Parmesan'] },
    { name: 'Vegetariana', description: 'Wholemeal base, tomato sauce, mozzarella and garden vegetables.', category: 'Pizzas', components: ['Wholemeal Dough', 'Tomato Sauce', 'Mozzarella', 'Mushrooms', 'Green Peppers', 'Red Onion', 'Black Olives', 'Cherry Tomatoes'] },
    { name: 'Vegan Garden', description: 'Gluten-free base, tomato sauce, vegan cheese, vegetables, rocket and cherry tomatoes.', category: 'Pizzas', components: ['Gluten-Free Dough', 'Tomato Sauce', 'Vegan Cheese', 'Mushrooms', 'Green Peppers', 'Red Onion', 'Sweetcorn', 'Rocket', 'Cherry Tomatoes'] },
    { name: 'Parma', description: 'Tomato sauce, buffalo mozzarella, prosciutto, rocket and parmesan.', category: 'Gourmet Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Buffalo Mozzarella', 'Prosciutto', 'Rocket', 'Parmesan'] },
    { name: 'Pesto Genovese', description: 'Basil pesto, mozzarella, cherry tomatoes and parmesan.', category: 'Gourmet Pizzas', components: ['Traditional Dough', 'Basil Pesto', 'Mozzarella', 'Cherry Tomatoes', 'Parmesan'] },
    { name: 'Gorgonzola e Noci', description: 'White sauce, mozzarella, gorgonzola and walnuts.', category: 'Gourmet Pizzas', components: ['Traditional Dough', 'White Cream Sauce', 'Mozzarella', 'Gorgonzola', 'Walnuts'] },
    { name: 'Frutti di Mare', description: 'Tomato sauce, prawns, mussels, squid, fresh basil and olive oil.', category: 'Gourmet Pizzas', components: ['Traditional Dough', 'Tomato Sauce', 'Prawns', 'Mussels', 'Squid Rings', 'Fresh Basil', 'Olive Oil'] }
];

function warn(message) {
    console.warn(`[Bootstrap] ${BOOTSTRAP_ID}: ${message}`);
}

async function findByName(Model, name, session) {
    return Model
        .findOne({ name })
        .collation(COLLATION)
        .session(session)
        .lean();
}

// Resolves names to identifiers inside the bootstrap transaction. Missing
// references (e.g. renamed by a Manager) are reported and the affected
// product is skipped instead of failing the whole bootstrap.
class Catalogue {
    constructor(session) {
        this.session = session;
        this.cache = new Map();
    }

    async id(Model, kind, name) {
        const key = `${kind}:${name.toLowerCase()}`;

        if (!this.cache.has(key)) {
            const document = await findByName(Model, name, this.session);
            this.cache.set(key, document ? String(document._id) : null);
        }

        const id = this.cache.get(key);

        if (id === null) {
            throw new Error(`${kind} not found: ${name}`);
        }

        return id;
    }

    category(name) {
        return this.id(ProductCategoryModel, 'Category', name);
    }

    allergens(names = []) {
        return Promise.all(
            names.map(name => this.id(AllergenModel, 'Allergen', name))
        );
    }

    componentType(name) {
        return this.id(PizzaComponentTypeModel, 'Pizza component type', name);
    }

    product(name) {
        return this.id(ProductModel, 'Product', name);
    }

    async sizeConfigurations(sizesByName) {
        const configurations = [];

        for (const [sizeName, [price, stockUnitsConsumed]] of
            Object.entries(sizesByName)) {
            const pizzaSizeCode = await this.id(
                PizzaSizeModel,
                'Pizza size',
                sizeName
            );

            configurations.push({ pizzaSizeCode, price, stockUnitsConsumed });
        }

        return configurations;
    }

    async recipe(itemsByName) {
        const items = [];

        for (const [name, quantity] of Object.entries(itemsByName)) {
            items.push({ productId: await this.product(name), quantity });
        }

        return { items };
    }

    remember(name, id) {
        this.cache.set(`Product:${name.toLowerCase()}`, id);
    }
}

async function persist(product, catalogue, session) {
    await ProductModel.create(
        [{
            _id: product.id,
            ...product.toState()
        }],
        { session }
    );

    catalogue.remember(product.name, product.id);
}

// Builds the product through the domain, so the seed obeys the same
// invariants as products created through the API.
async function seed(definition, catalogue, session, build) {
    if (await findByName(ProductModel, definition.name, session)) {
        return;
    }

    let product;

    try {
        product = new Product({
            id: randomUUID(),
            ...(await build(definition))
        });
    } catch (error) {
        warn(`skipped "${definition.name}" (${error.message}).`);
        return;
    }

    await persist(product, catalogue, session);
}

async function checkComponentCounts(pizza, componentNames, session) {
    const types = await PizzaComponentTypeModel
        .find()
        .session(session)
        .lean();

    const components = await Promise.all(
        componentNames.map(name => findByName(ProductModel, name, session))
    );

    for (const type of types) {
        const count = components.filter(
            component =>
                component?.pizzaComponentTypeCode === String(type._id)
        ).length;

        if (
            count < type.minComponents ||
            (type.maxComponents !== null && count > type.maxComponents)
        ) {
            throw new Error(
                `${count} component(s) of type ${type.name} breaks its limits`
            );
        }
    }

    const inactive = components.find(component => !component?.active);

    if (inactive) {
        throw new Error(`inactive component ${inactive.name}`);
    }

    return pizza;
}

async function bootstrapProducts() {
    await ProductModel.init();

    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {
            const catalogue = new Catalogue(session);
            const ingredients = await catalogue.category('Ingredients')
                .catch(() => null);

            if (ingredients === null) {
                warn('category "Ingredients" not found; nothing seeded.');
                return;
            }

            for (const material of rawMaterials) {
                await seed(material, catalogue, session, async m => ({
                    name: m.name,
                    description: m.description,
                    categoryCode: ingredients,
                    allergenCodes: await catalogue.allergens(m.allergens),
                    isSellable: false,
                    pizzaComponentTypeCode: await catalogue.componentType(m.type),
                    stockInformation: { stockUnits: m.stock },
                    productionMode: 'PURCHASED',
                    measurementUnit: m.unit
                }));
            }

            for (const component of pizzaComponents) {
                await seedPizzaComponent(component, catalogue, session, ingredients);
            }

            for (const item of directlySoldProducts) {
                await seed(item, catalogue, session, async p => ({
                    name: p.name,
                    description: p.description,
                    categoryCode: await catalogue.category(p.category),
                    allergenCodes: await catalogue.allergens(p.allergens),
                    isSellable: true,
                    sellingInformation: {
                        price: p.price,
                        stockUnitsConsumed: 1
                    },
                    stockInformation: { stockUnits: p.stock },
                    productionMode: 'PURCHASED',
                    measurementUnit: 'UNIT'
                }));
            }

            for (const pizza of predefinedPizzas) {
                await seedPizza(pizza, catalogue, session);
            }
        }
    );
}

function seedPizzaComponent(component, catalogue, session, ingredients) {
    return seed(component, catalogue, session, async c => ({
        name: c.name,
        description: c.description,
        categoryCode: ingredients,
        allergenCodes: await catalogue.allergens(c.allergens),
        isSellable: false,
        pizzaComponentTypeCode: await catalogue.componentType(c.type),
        stockInformation: { stockUnits: c.stock },
        componentSizeConfigurations:
            await catalogue.sizeConfigurations(c.sizes),
        productionMode: c.recipe ? 'INTERNAL' : 'PURCHASED',
        recipe: c.recipe ? await catalogue.recipe(c.recipe) : null,
        measurementUnit: c.unit
    }));
}

// Seeds the named demonstration pizza components that are still missing, for
// later updates of databases seeded before they were added (see
// bootstrapRecipeUpdates). Must run inside a bootstrap transaction.
async function seedMissingPizzaComponents(names, session) {
    const catalogue = new Catalogue(session);
    const ingredients = await catalogue.category('Ingredients').catch(() => null);

    if (ingredients === null) {
        warn('category "Ingredients" not found; nothing seeded.');
        return;
    }

    for (const component of pizzaComponents.filter(c => names.includes(c.name))) {
        await seedPizzaComponent(component, catalogue, session, ingredients);
    }
}

function seedPizza(pizza, catalogue, session) {
    return seed(pizza, catalogue, session, async p => {
        await checkComponentCounts(p, p.components, session);

        const category = await findByName(
            ProductCategoryModel,
            p.category,
            session
        );

        if (!category?.forPredefinedPizzas) {
            throw new Error(
                `category ${p.category} is not marked for predefined pizzas`
            );
        }

        return {
            name: p.name,
            description: p.description,
            categoryCode: String(category._id),
            isSellable: true,
            defaultPizzaConfiguration: {
                components: await Promise.all(
                    p.components.map(name => catalogue.product(name))
                )
            }
        };
    });
}

bootstrapProducts.seedMissingPizzaComponents = seedMissingPizzaComponents;
// The seed definitions, for later updates of databases seeded before.
bootstrapProducts.pizzaComponents = pizzaComponents;
bootstrapProducts.directlySoldProducts = directlySoldProducts;

module.exports = bootstrapProducts;
