const express = require('express');

const validate = require('../middleware/validate.middleware');

const {
    bomCalculationBody,
    requirementsCalculationBody
} = require('../validators/planning.validator');

const { ROLES } = require('../../domain/user/Role');

// AI05: planning calculations requested by the Manager.
function createPlanningCalculationRoutes(planningController, routeGuards) {
    const router = express.Router();

    const asyncHandler = fn => (req, res, next) =>
        Promise.resolve(fn(req, res, next)).catch(next);

    router.use(
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER)
    );

    router.post(
        '/bom',
        validate({ body: bomCalculationBody }),
        asyncHandler(planningController.calculateBom)
    );

    router.post(
        '/requirements',
        validate({ body: requirementsCalculationBody }),
        asyncHandler(planningController.calculateRequirements)
    );

    return router;
}

module.exports = createPlanningCalculationRoutes;
