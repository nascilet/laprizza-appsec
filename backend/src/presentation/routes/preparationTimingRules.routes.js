const express = require('express');

const validate = require('../middleware/validate.middleware');
const { PERMISSIONS } = require('../../domain/user/Permission');
const { timingRulesVersionParams, timingRulesBody } = require('../validators/kitchenResource.validator');

function createPreparationTimingRulesRoutes(controller, routeGuards) {
    const router = express.Router();

    router.get(
        '/',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_KITCHEN_RESOURCES),
        controller.list
    );

    router.get(
        '/:version',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_KITCHEN_RESOURCES),
        validate({ params: timingRulesVersionParams }),
        controller.get
    );

    router.post(
        '/',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.MANAGE_KITCHEN_RESOURCES),
        validate({ body: timingRulesBody }),
        controller.create
    );

    router.post(
        '/:version/activate',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.MANAGE_KITCHEN_RESOURCES),
        validate({ params: timingRulesVersionParams }),
        controller.activate
    );

    return router;
}

module.exports = createPreparationTimingRulesRoutes;
