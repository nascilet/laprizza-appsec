const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    pizzaSizeIdParams,
    searchPizzaSizesQuery,
    pizzaSizeBody,
    createPizzaSizeBody
} = require('../validators/pizzaSize.validator');
const { ROLES } = require('../../domain/user/Role');

function createPizzaSizeRoutes(pizzaSizeController, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];

    router.post(
        '/pizza-sizes',
        ...managerOnly,
        validate({ body: createPizzaSizeBody }),
        pizzaSizeController.create
    );

    router.get(
        '/pizza-sizes',
        ...managerOnly,
        validate({ query: searchPizzaSizesQuery }),
        pizzaSizeController.list
    );

    router.get(
        '/pizza-sizes/:code',
        ...managerOnly,
        validate({ params: pizzaSizeIdParams }),
        pizzaSizeController.getById
    );

    router.patch(
        '/pizza-sizes/:code',
        ...managerOnly,
        validate({ params: pizzaSizeIdParams, body: pizzaSizeBody }),
        pizzaSizeController.update
    );

    router.delete(
        '/pizza-sizes/:code',
        ...managerOnly,
        validate({ params: pizzaSizeIdParams }),
        pizzaSizeController.delete
    );

    return router;
}

module.exports = createPizzaSizeRoutes;