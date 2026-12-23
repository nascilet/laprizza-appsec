
'use strict';


const ProductCategory = require('../../domain/productCategory/ProductCategory');
const ProductCategoryModel = require(
    '../database/models/ProductCategoryModel'
);

const BootstrapRunner = require(
    './BootstrapRunner'
);

const ProductModel = require(
    '../database/models/ProductModel'
);

const BOOTSTRAP_ID = 'product-categories-v1';

// Domain rule 4.5: predefined pizzas belong to categories marked for them.
// Marks the seeded "Pizzas" category and every category that already holds
// predefined pizzas, so data created before the rule stays valid.
const PIZZA_CATEGORIES_BOOTSTRAP_ID = 'product-categories-v2-pizza-categories';

// Further categories for the demonstration catalogue (bootstrapProducts).
const CATALOGUE_CATEGORIES_BOOTSTRAP_ID = 'product-categories-v3-catalogue';

const COLLATION = {
    locale: 'en',
    strength: 2
};

const catalogueCategories = [
    {
        name: 'Gourmet Pizzas',
        description: 'Signature pizzas with premium ingredients.',
        forPredefinedPizzas: true
    },
    {
        name: 'Ingredients',
        description: 'Pizza components and raw materials used in the kitchen.'
    }
];

async function seedCategories(categories, session) {
    for (const category of categories) {
        const existing =
            await ProductCategoryModel
                .findOne({
                    name: category.name
                })
                .collation(COLLATION)
                .session(session)
                .lean();

        if (existing) {
            continue;
        }

        await ProductCategoryModel.create(
            [{ _id: ProductCategory.create(category).code, ...category }],
            { session }
        );
    }
}

const initialCategories = [
    {
        name: 'Pizzas',
        description: 'Pizzas available on the menu.',
        forPredefinedPizzas: true
    },
    {
        name: 'Beverages',
        description: 'Beverages available for sale.'
    },
    {
        name: 'Starters',
        description: 'Appetizers and side dishes.'
    },
    {
        name: 'Desserts',
        description: 'Desserts available on the menu.'
    }
];

async function bootstrapProductCategories() {
    await ProductCategoryModel.init();

    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        session => seedCategories(initialCategories, session)
    );

    await BootstrapRunner.run(
        PIZZA_CATEGORIES_BOOTSTRAP_ID,
        async session => {
            const categoryCodes = await ProductModel
                .distinct(
                    'categoryCode',
                    { defaultPizzaConfiguration: { $ne: null } }
                )
                .session(session);

            await ProductCategoryModel
                .updateMany(
                    {
                        $or: [
                            { name: 'Pizzas' },
                            { _id: { $in: categoryCodes } }
                        ]
                    },
                    { $set: { forPredefinedPizzas: true } }
                )
                .collation(COLLATION)
                .session(session);
        }
    );

    await BootstrapRunner.run(
        CATALOGUE_CATEGORIES_BOOTSTRAP_ID,
        session => seedCategories(catalogueCategories, session)
    );
}

module.exports = bootstrapProductCategories;
