const express = require('express');

const validate = require('../middleware/validate.middleware');
const { PERMISSIONS } = require('../../domain/user/Permission');
const {
    resourceIdParams,
    changeIdParams,
    availabilityChangeBody,
    revocationBody,
    resourcesQuery
} = require('../validators/kitchenResource.validator');

// Managers manage resources; Restaurant Staff consults them (AA08).
function createKitchenResourceRoutes(controller, routeGuards) {
    const router = express.Router();

    router.get(
        '/',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_KITCHEN_RESOURCES),
        validate({ query: resourcesQuery }),
        controller.list
    );

    router.post(
        '/availability-changes/:changeId/revoke',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.MANAGE_KITCHEN_RESOURCES),
        // AA09: resource availability changes.
        routeGuards.audit({
            action: 'RESOURCE_AVAILABILITY_REVOKED',
            targetType: 'availability_change',
            targetId: req => req.params.changeId
        }),
        validate({ params: changeIdParams, body: revocationBody }),
        controller.revokeChange
    );

    router.post(
        '/:resourceId/availability-changes',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.MANAGE_KITCHEN_RESOURCES),
        routeGuards.audit({
            action: 'RESOURCE_AVAILABILITY_CHANGED',
            targetType: 'kitchen_resource',
            targetId: req => req.params.resourceId,
            details: (req, body) => ({ changeId: body.id })
        }),
        validate({ params: resourceIdParams, body: availabilityChangeBody }),
        controller.recordChange
    );

    return router;
}

module.exports = createKitchenResourceRoutes;
