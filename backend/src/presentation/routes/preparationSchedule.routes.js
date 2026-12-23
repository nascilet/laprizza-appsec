const express = require('express');

const validate = require('../middleware/validate.middleware');
const { scheduleRequestBody } = require('../validators/preparationSchedule.validator');
const { PERMISSIONS } = require('../../domain/user/Permission');

// AI07: a Manager requests a proposed pizza schedule (ADR-0025). Nothing is
// saved or activated here (BCK14).
function createPreparationScheduleRoutes(preparationScheduleController, routeGuards) {
    const router = express.Router();

    router.use(
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.MANAGE_PREPARATION_PLANS)
    );

    router.post(
        '/',
        // AA09: the Proposed plan this request creates (BCK14).
        routeGuards.audit({
            action: 'PLAN_PROPOSED',
            targetType: 'preparation_plan',
            targetId: (req, body) => body.planId,
            details: (req, body) => ({ algorithm: req.body?.algorithm?.id, snapshotId: body.snapshotId, simulation: body.simulation })
        }),
        validate({ body: scheduleRequestBody }),
        preparationScheduleController.request
    );

    return router;
}

module.exports = createPreparationScheduleRoutes;
