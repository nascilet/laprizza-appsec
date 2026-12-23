const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    createBomCalculationBody,
    bomCalculationIdParams
} = require('../validators/bomCalculation.validator');
const { ROLES } = require('../../domain/user/Role');

// AI01: BOM calculations, Manager only (Table 1: execute BOM, consult the
// results and explicitly confirm permitted stock changes).
function createBomCalculationRoutes(bomCalculationController, routeGuards) {
    const router = express.Router();

    const asyncHandler = fn => (req, res, next) =>
        Promise.resolve(fn(req, res, next)).catch(next);

    router.use(routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER));

    router.get('/demo-scenarios', asyncHandler(bomCalculationController.listDemoScenarios));

    router.post(
        '/',
        validate({ body: createBomCalculationBody }),
        asyncHandler(bomCalculationController.create)
    );

    router.get('/', asyncHandler(bomCalculationController.list));

    router.get(
        '/:id',
        validate({ params: bomCalculationIdParams }),
        asyncHandler(bomCalculationController.getById)
    );

    router.post(
        '/:id/consumption',
        validate({ params: bomCalculationIdParams }),
        asyncHandler(bomCalculationController.confirmConsumption)
    );

    return router;
}

module.exports = createBomCalculationRoutes;
