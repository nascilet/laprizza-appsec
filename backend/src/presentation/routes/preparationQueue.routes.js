const express = require('express');

const validate = require('../middleware/validate.middleware');
const { PERMISSIONS } = require('../../domain/user/Permission');
const { preparationQueueQuery } = require('../validators/order.validator');

function createPreparationQueueRoutes(preparationQueueController, routeGuards) {
    const router = express.Router();

    router.get(
        '/items',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_ORDERS_AND_QUEUE),
        validate({ query: preparationQueueQuery }),
        preparationQueueController.list
    );

    return router;
}

module.exports = createPreparationQueueRoutes;
