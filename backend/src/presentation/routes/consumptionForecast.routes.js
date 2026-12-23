const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    consumptionForecastIdParams,
    consumptionForecastBody,
    consumptionForecastUpdateBody
} = require('../validators/consumptionForecast.validator');
const { ROLES } = require('../../domain/user/Role');

// WEB07: consumption forecasts, Manager only.
function createConsumptionForecastRoutes(consumptionForecastController, routeGuards) {
    const router = express.Router();

    router.use(
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER)
    );

    router.post(
        '/',
        validate({ body: consumptionForecastBody }),
        consumptionForecastController.create
    );

    router.get('/', consumptionForecastController.list);

    router.get(
        '/:id',
        validate({ params: consumptionForecastIdParams }),
        consumptionForecastController.getById
    );

    router.put(
        '/:id',
        validate({ params: consumptionForecastIdParams, body: consumptionForecastUpdateBody }),
        consumptionForecastController.update
    );

    router.delete(
        '/:id',
        validate({ params: consumptionForecastIdParams }),
        consumptionForecastController.delete
    );

    return router;
}

module.exports = createConsumptionForecastRoutes;
