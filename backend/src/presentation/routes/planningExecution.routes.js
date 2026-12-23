const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    forecastExecutionParams,
    forecastExecutionBody,
    planningExecutionIdParams,
    searchPlanningExecutionsQuery
} = require('../validators/planningExecution.validator');
const { ROLES } = require('../../domain/user/Role');

// WEB07: forecast executions, Manager only. Mounted at /api, so the guards
// are applied per route.
function createPlanningExecutionRoutes(planningExecutionController, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];

    router.post(
        '/consumption-forecasts/:id/executions',
        ...managerOnly,
        validate({ params: forecastExecutionParams, body: forecastExecutionBody }),
        planningExecutionController.execute
    );

    router.get(
        '/planning-executions',
        ...managerOnly,
        validate({ query: searchPlanningExecutionsQuery }),
        planningExecutionController.list
    );

    router.get(
        '/planning-executions/:id',
        ...managerOnly,
        validate({ params: planningExecutionIdParams }),
        planningExecutionController.getById
    );

    return router;
}

module.exports = createPlanningExecutionRoutes;
