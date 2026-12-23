
const express = require('express');

const validate =
    require('../middleware/validate.middleware');

const {
    pizzaComponentTypeIdParams,
    createPizzaComponentTypeBody,
    updatePizzaComponentTypeBody,
    searchPizzaComponentTypesQuery
} = require('../validators/pizzaComponentType.validator');

const { ROLES } = require('../../domain/user/Role');

function createPizzaComponentTypeRoutes(pizzaComponentTypeController, routeGuards) {
    const router = express.Router();

    const asyncHandler = fn => (req, res, next) =>
        Promise.resolve(fn(req, res, next)).catch(next);

    router.use(
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER)
    );

    router.post(
        '/',
        validate({ body: createPizzaComponentTypeBody }),
        asyncHandler(pizzaComponentTypeController.create)
    );

    router.get(
        '/',
        validate({ query: searchPizzaComponentTypesQuery }),
        asyncHandler(pizzaComponentTypeController.list)
    );

    router.get(
        '/:code',
        validate({ params: pizzaComponentTypeIdParams }),
        asyncHandler(pizzaComponentTypeController.getById)
    );

    router.put(
        '/:code',
        validate({
            params: pizzaComponentTypeIdParams,
            body: updatePizzaComponentTypeBody
        }),
        asyncHandler(pizzaComponentTypeController.update)
    );

    router.delete(
        '/:code',
        validate({ params: pizzaComponentTypeIdParams }),
        asyncHandler(pizzaComponentTypeController.remove)
    );

    return router;
}

module.exports = createPizzaComponentTypeRoutes;
