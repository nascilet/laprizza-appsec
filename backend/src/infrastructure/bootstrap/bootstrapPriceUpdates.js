'use strict';

const ProductModel = require('../database/models/ProductModel');
const PizzaSizeModel = require('../database/models/PizzaSizeModel');

const BootstrapRunner = require('./BootstrapRunner');
const bootstrapProducts = require('./bootstrapProducts');

// WEB08: the demonstration prices were too low to be realistic, so they were
// raised in the seed (bootstrapProducts). The catalogue is only seeded once,
// so databases seeded before are updated here, once. Only prices still equal
// to the original seed are changed: a price a Manager has set is kept.
const BOOTSTRAP_ID = 'products-v4-realistic-prices';

const COLLATION = { locale: 'en', strength: 2 };

const SIZE_NAMES = ['Small', 'Medium', 'Large'];

// Original seed prices: [Small, Medium, Large] per pizza component.
const ORIGINAL_SIZE_PRICES = {
    'Olive Oil': [0.20, 0.30, 0.40],
    'Dried Oregano': [0.10, 0.10, 0.20],
    'Traditional Dough': [4.00, 5.50, 7.00],
    'Wholemeal Dough': [4.50, 6.00, 7.50],
    'Gluten-Free Dough': [5.50, 7.00, 8.50],
    'Tomato Sauce': [0.50, 0.75, 1.00],
    'White Cream Sauce': [0.80, 1.10, 1.40],
    'Basil Pesto': [1.00, 1.50, 2.00],
    'Mozzarella': [1.00, 1.50, 2.00],
    'Buffalo Mozzarella': [1.80, 2.50, 3.20],
    'Vegan Cheese': [1.50, 2.00, 2.50],
    'Ham': [1.00, 1.50, 2.00],
    'Pepperoni': [1.20, 1.80, 2.40],
    'Bacon': [1.20, 1.80, 2.40],
    'Prosciutto': [1.80, 2.50, 3.20],
    'Tuna': [1.20, 1.80, 2.40],
    'Anchovies': [1.20, 1.80, 2.40],
    'Prawns': [2.00, 3.00, 4.00],
    'Mussels': [1.80, 2.70, 3.60],
    'Squid Rings': [1.60, 2.40, 3.20],
    'Mushrooms': [0.80, 1.20, 1.60],
    'Black Olives': [0.80, 1.20, 1.60],
    'Red Onion': [0.60, 0.90, 1.20],
    'Green Peppers': [0.60, 0.90, 1.20],
    'Cherry Tomatoes': [0.80, 1.20, 1.60],
    'Pineapple': [0.80, 1.20, 1.60],
    'Sweetcorn': [0.60, 0.90, 1.20],
    'Jalapeños': [0.60, 0.90, 1.20],
    'Rocket': [0.50, 0.75, 1.00],
    'Fresh Basil': [0.30, 0.40, 0.50],
    'Walnuts': [1.00, 1.50, 2.00],
    'Parmesan': [0.80, 1.20, 1.60],
    'Gorgonzola': [1.20, 1.80, 2.40],
    'Goat Cheese': [1.20, 1.80, 2.40]
};

// Original seed prices of the directly sold products.
const ORIGINAL_PRICES = {
    'Cola 33cl': 2.00,
    'Cola Zero 33cl': 2.00,
    'Lemon Iced Tea 33cl': 2.00,
    'Still Water 50cl': 1.20,
    'Sparkling Water 50cl': 1.50,
    'Lager Beer 33cl': 2.50,
    'Red Wine 75cl': 14.00,
    'Garlic Bread': 3.50,
    'Sesame Breadsticks': 2.50,
    'Mozzarella Sticks': 5.00,
    'Calamari Fritti': 6.50,
    'Chicken Wings': 6.00,
    'Tiramisu': 4.50,
    'Panna Cotta': 4.00,
    'Chocolate Lava Cake': 4.50,
    'Pistachio Cannoli': 4.00,
    'Lemon Sorbet': 3.00
};

const same = (a, b) => Math.abs(a - b) < 0.001;

async function sizeNamesByCode(session) {
    const sizes = await PizzaSizeModel.find().session(session).lean();
    return new Map(sizes.map(size => [String(size._id), size.name]));
}

async function updateComponent(definition, sizeNames, session) {
    const original = ORIGINAL_SIZE_PRICES[definition.name];
    const product = await ProductModel.findOne({ name: definition.name }).collation(COLLATION).session(session).lean();

    if (!original || !product?.componentSizeConfigurations?.length) {
        return;
    }

    const configurations = product.componentSizeConfigurations;
    const indexOf = configuration => SIZE_NAMES.indexOf(sizeNames.get(String(configuration.pizzaSizeCode)));

    const unchanged = configurations.every(configuration => {
        const index = indexOf(configuration);
        return index !== -1 && same(configuration.price, original[index]);
    });

    if (!unchanged) {
        return;
    }

    await ProductModel.updateOne(
        { _id: product._id },
        {
            $set: {
                componentSizeConfigurations: configurations.map(configuration => ({
                    ...configuration,
                    price: definition.sizes[SIZE_NAMES[indexOf(configuration)]][0]
                }))
            }
        },
        { session }
    );
}

async function updateDirectlySold(definition, session) {
    const original = ORIGINAL_PRICES[definition.name];
    const product = await ProductModel.findOne({ name: definition.name }).collation(COLLATION).session(session).lean();

    if (original === undefined || !product?.sellingInformation || !same(product.sellingInformation.price, original)) {
        return;
    }

    await ProductModel.updateOne(
        { _id: product._id },
        { $set: { 'sellingInformation.price': definition.price } },
        { session }
    );
}

async function bootstrapPriceUpdates() {
    await BootstrapRunner.run(BOOTSTRAP_ID, async session => {
        const sizeNames = await sizeNamesByCode(session);

        for (const component of bootstrapProducts.pizzaComponents) {
            await updateComponent(component, sizeNames, session);
        }

        for (const product of bootstrapProducts.directlySoldProducts) {
            await updateDirectlySold(product, session);
        }
    });
}

bootstrapPriceUpdates.BOOTSTRAP_ID = BOOTSTRAP_ID;
bootstrapPriceUpdates.ORIGINAL_SIZE_PRICES = ORIGINAL_SIZE_PRICES;
bootstrapPriceUpdates.ORIGINAL_PRICES = ORIGINAL_PRICES;

module.exports = bootstrapPriceUpdates;
