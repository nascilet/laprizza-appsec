const express = require('express');

const { ROLES } = require('../../domain/user/Role');

// WEB07: planning exports, Manager only.
function createPlanningExportRoutes(planningExportController, routeGuards) {
    const router = express.Router();

    router.use(
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER)
    );

    router.get('/products', planningExportController.exportProducts);

    return router;
}

module.exports = createPlanningExportRoutes;
