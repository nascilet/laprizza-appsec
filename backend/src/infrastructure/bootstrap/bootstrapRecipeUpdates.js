'use strict';

const ProductModel = require('../database/models/ProductModel');

const BootstrapRunner = require('./BootstrapRunner');
const bootstrapProducts = require('./bootstrapProducts');

// WEB08: later changes to the demonstration recipes, so the pizza studio
// matches the catalogue pictures. The demonstration catalogue is only seeded
// once, so databases seeded before a change are updated here, once per
// change. A recipe a Manager has already changed is left as it is.

const COLLATION = { locale: 'en', strength: 2 };

const UPDATES = [
    {
        id: 'products-v2-vegan-garden-rocket-tomatoes',
        pizza: 'Vegan Garden',
        original: ['Gluten-Free Dough', 'Tomato Sauce', 'Vegan Cheese', 'Mushrooms', 'Green Peppers', 'Red Onion', 'Sweetcorn'],
        added: ['Rocket', 'Cherry Tomatoes'],
        originalDescription: 'Gluten-free base, tomato sauce, vegan cheese and vegetables.',
        description: 'Gluten-free base, tomato sauce, vegan cheese, vegetables, rocket and cherry tomatoes.'
    },
    {
        // The seafood pizza gains two new components, created first if missing.
        id: 'products-v3-frutti-di-mare-seafood',
        pizza: 'Frutti di Mare',
        newComponents: ['Mussels', 'Squid Rings'],
        original: ['Traditional Dough', 'Tomato Sauce', 'Prawns', 'Fresh Basil', 'Olive Oil'],
        added: ['Mussels', 'Squid Rings'],
        // Right after the prawns, as in the seed.
        after: 'Prawns',
        originalDescription: 'Tomato sauce, prawns, fresh basil and olive oil.',
        description: 'Tomato sauce, prawns, mussels, squid, fresh basil and olive oil.'
    }
];

async function idsOf(names, session) {
    const ids = [];

    for (const name of names) {
        const product = await ProductModel.findOne({ name }).collation(COLLATION).session(session).lean();

        if (!product) {
            return null;
        }

        ids.push(product._id);
    }

    return ids;
}

async function apply(update, session) {
    if (update.newComponents) {
        await bootstrapProducts.seedMissingPizzaComponents(update.newComponents, session);
    }

    const pizza = await ProductModel.findOne({ name: update.pizza }).collation(COLLATION).session(session).lean();
    const original = await idsOf(update.original, session);
    const added = await idsOf(update.added, session);

    if (!pizza?.defaultPizzaConfiguration || !original || !added) {
        return;
    }

    const current = pizza.defaultPizzaConfiguration.components;
    const unchanged = current.length === original.length && original.every(id => current.includes(id));

    if (!unchanged) {
        return;
    }

    const [after] = update.after ? await idsOf([update.after], session) : [null];
    const position = after ? current.indexOf(after) + 1 : current.length;
    const components = [...current.slice(0, position), ...added, ...current.slice(position)];

    await ProductModel.updateOne(
        { _id: pizza._id },
        {
            $set: {
                'defaultPizzaConfiguration.components': components,
                ...(pizza.description === update.originalDescription ? { description: update.description } : {})
            }
        },
        { session }
    );
}

async function bootstrapRecipeUpdates() {
    for (const update of UPDATES) {
        await BootstrapRunner.run(update.id, session => apply(update, session));
    }
}

bootstrapRecipeUpdates.UPDATES = UPDATES;
bootstrapRecipeUpdates.BOOTSTRAP_ID = UPDATES[0].id;

module.exports = bootstrapRecipeUpdates;
