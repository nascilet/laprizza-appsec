const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    productParams,
    productAndPizzaSizeParams,
    componentSizeConfigurationBody
} = require('../validators/componentSizeConfiguration.validator');
const { ROLES } = require('../../domain/user/Role');

function createComponentSizeConfigurationRoutes(controller, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];
    const basePath = '/products/:productId/size-configurations';

    router.get(
        basePath,
        ...managerOnly,
        validate({ params: productParams }),
        controller.list
    );

    router.get(
        `${basePath}/:pizzaSizeCode`,
        ...managerOnly,
        validate({ params: productAndPizzaSizeParams }),
        controller.getByPizzaSize
    );

    router.put(
        `${basePath}/:pizzaSizeCode`,
        ...managerOnly,
        validate({
            params: productAndPizzaSizeParams,
            body: componentSizeConfigurationBody
        }),
        controller.configure
    );

    router.delete(
        `${basePath}/:pizzaSizeCode`,
        ...managerOnly,
        validate({ params: productAndPizzaSizeParams }),
        controller.remove
    );

    return router;
}

module.exports = createComponentSizeConfigurationRoutes;