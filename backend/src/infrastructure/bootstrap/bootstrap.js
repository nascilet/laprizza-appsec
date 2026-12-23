
'use strict';

const bootstrapInitialAdministrator = require(
    './bootstrapInitialAdministrator'
);

const bootstrapInitialManager = require(
    './bootstrapInitialManager'
);

const bootstrapInitialCustomer = require(
    './bootstrapInitialCustomer'
);

const bootstrapInitialStaff = require(
    './bootstrapInitialStaff'
);

const bootstrapInitialManagerCustomer = require(
    './bootstrapInitialManagerCustomer'
);

const bootstrapProductCategories = require(
    './bootstrapProductCategories'
);

const bootstrapAllergens = require(
    './bootstrapAllergens'
);

const bootstrapPizzaSizes = require(
    './bootstrapPizzaSizes'
);

const bootstrapPizzaComponentTypes = require(
    './bootstrapPizzaComponentTypes'
);

const bootstrapProducts = require(
    './bootstrapProducts'
);

const bootstrapPreparationTimingRules = require(
    './bootstrapPreparationTimingRules'
);

const bootstrapProductImages = require(
    './bootstrapProductImages'
);

const bootstrapRecipeUpdates = require(
    './bootstrapRecipeUpdates'
);

const bootstrapPriceUpdates = require(
    './bootstrapPriceUpdates'
);

async function bootstrap() {
    console.log('[Bootstrap] Starting initialization...');

    await bootstrapInitialAdministrator();
    await bootstrapInitialManager();
    await bootstrapInitialStaff();
    await bootstrapInitialCustomer();
    await bootstrapInitialManagerCustomer();

    await bootstrapProductCategories();

    await bootstrapAllergens();

    await bootstrapPizzaSizes();

    await bootstrapPizzaComponentTypes();

    // Maps the component types above to their timing roles (BCK13).
    await bootstrapPreparationTimingRules();

    // Needs the categories, allergens, sizes and component types above.
    await bootstrapProducts();

    // Later changes to the demonstration recipes, for databases seeded before.
    await bootstrapRecipeUpdates();

    // Realistic demonstration prices, for databases seeded before.
    await bootstrapPriceUpdates();

    // Pictures of the sellable products seeded above.
    await bootstrapProductImages();

    console.log(
        '[Bootstrap] Initialization completed successfully.'
    );
}

module.exports = bootstrap;
