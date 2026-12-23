const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    catalogueProductIdParams,
    searchCatalogueQuery
} = require('../validators/catalogue.validator');

// The catalogue is public: customers can consult the products offered for
// sale without an account. It only exposes information meant for customers.
function createCatalogueRoutes(controller) {
    const router = express.Router();

    router.get(
        '/catalogue/products',
        validate({ query: searchCatalogueQuery }),
        controller.list
    );

    // WEB08: components, sizes and rules to personalize a pizza.
    router.get('/catalogue/pizza-builder', controller.pizzaBuilder);

    router.get(
        '/catalogue/products/:id',
        validate({ params: catalogueProductIdParams }),
        controller.getById
    );

    return router;
}

module.exports = createCatalogueRoutes;