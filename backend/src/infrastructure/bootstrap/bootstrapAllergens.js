
'use strict';

const Allergen = require('../../domain/allergen/Allergen');
const AllergenModel = require(
    '../database/models/AllergenModel'
);

const BootstrapRunner = require(
    './BootstrapRunner'
);

const BOOTSTRAP_ID = 'allergens-v1';

// The 14 allergens that must be declared in the EU
// (Regulation (EU) No 1169/2011, Annex II).
const EU_ALLERGENS_BOOTSTRAP_ID = 'allergens-v2-eu-regulation';

const COLLATION = {
    locale: 'en',
    strength: 2
};

const initialAllergens = [
    'Gluten',
    'Milk',
    'Eggs',
    'Soy',
    'Peanuts'
];

// Short names; the first five keep the names already seeded by v1.
const euAllergens = [
    'Gluten',       // Cereals containing gluten
    'Crustaceans',
    'Eggs',
    'Fish',
    'Peanuts',
    'Soy',          // Soybeans
    'Milk',         // Milk, including lactose
    'Tree Nuts',    // Almonds, hazelnuts, walnuts, cashews, pistachios...
    'Celery',
    'Mustard',
    'Sesame',
    'Sulphites',    // Sulphur dioxide and sulphites
    'Lupin',
    'Molluscs'
];

async function seedAllergens(names, session) {
    for (const name of names) {
        const existing = await AllergenModel
            .findOne({ name })
            .collation(COLLATION)
            .session(session)
            .lean();

        if (existing) {
            continue;
        }

        // Identity chosen by the domain (ADR-0024): the EU allergen code.
        await AllergenModel.create(
            [{ _id: Allergen.create({ name }).code, name }],
            { session }
        );
    }
}

async function bootstrapAllergens() {
    await AllergenModel.init();

    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        session => seedAllergens(initialAllergens, session)
    );

    await BootstrapRunner.run(
        EU_ALLERGENS_BOOTSTRAP_ID,
        session => seedAllergens(euAllergens, session)
    );
}

bootstrapAllergens.euAllergens = euAllergens;

module.exports = bootstrapAllergens;
