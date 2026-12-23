const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    predefinedPizzaIdParams,
    createPredefinedPizzaBody,
    defaultPizzaConfigurationBody
} = require('../validators/predefinedPizza.validator');
const { ROLES } = require('../../domain/user/Role');

function createPredefinedPizzaRoutes(controller, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];
    const basePath = '/predefined-pizzas';

    router.post(
        basePath,
        ...managerOnly,
        validate({ body: createPredefinedPizzaBody }),
        controller.create
    );

    router.get(
        `${basePath}/:id/default-configuration`,
        ...managerOnly,
        validate({ params: predefinedPizzaIdParams }),
        controller.getDefaultConfiguration
    );

    router.put(
        `${basePath}/:id/default-configuration`,
        ...managerOnly,
        validate({
            params: predefinedPizzaIdParams,
            body: defaultPizzaConfigurationBody
        }),
        controller.updateDefaultConfiguration
    );

    router.get(
        `${basePath}/:id/available-sizes`,
        ...managerOnly,
        validate({ params: predefinedPizzaIdParams }),
        controller.getAvailableSizes
    );

    return router;
}

module.exports = createPredefinedPizzaRoutes;
