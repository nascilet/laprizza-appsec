const express = require('express');

const validate = require('../middleware/validate.middleware');
const { PERMISSIONS } = require('../../domain/user/Permission');
const kitchenConfigurationValidator = require(
    '../validators/kitchenConfiguration.validator'
);

function createKitchenConfigurationRoutes(controller, routeGuards) {

    const router = express.Router();

    // AA08: configurations are kitchen resources; the viewer reads the active
    // one and the revision a plan was made with.
    const managerOnly = routeGuards.requirePermission(PERMISSIONS.MANAGE_KITCHEN_RESOURCES);

    router.get(
        '/active',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_KITCHEN_VIEWER),
        controller.getActive
    );

    router.post(
        '/import',
        routeGuards.authenticate,
        managerOnly,
        validate({
            body: kitchenConfigurationValidator.importConfiguration
        }),
        controller.import
    );

    router.get(
        '/',
        routeGuards.authenticate,
        managerOnly,
        controller.getAll
    );

    router.post(
        '/',
        routeGuards.authenticate,
        managerOnly,
        validate({
            body: kitchenConfigurationValidator.createConfiguration
        }),
        controller.create
    );

    router.get(
        '/:code',
        routeGuards.authenticate,
        managerOnly,
        validate({
            params: kitchenConfigurationValidator.configurationId
        }),
        controller.getById
    );

    // BCK13: the revision a saved plan was made with.
    router.get(
        '/:code/revisions/:revision',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_KITCHEN_VIEWER),
        validate({
            params: kitchenConfigurationValidator.configurationRevision
        }),
        controller.getRevision
    );

    router.put(
        '/:code',
        routeGuards.authenticate,
        managerOnly,
        validate({
            params: kitchenConfigurationValidator.configurationId,
            body: kitchenConfigurationValidator.updateConfiguration
        }),
        controller.update
    );

    router.patch(
        '/:code/activate',
        routeGuards.authenticate,
        managerOnly,
        validate({
            params: kitchenConfigurationValidator.configurationId
        }),
        controller.activate
    );

    router.delete(
        '/:code',
        routeGuards.authenticate,
        managerOnly,
        validate({
            params: kitchenConfigurationValidator.configurationId
        }),
        controller.delete
    );

    return router;
}

module.exports = createKitchenConfigurationRoutes;
