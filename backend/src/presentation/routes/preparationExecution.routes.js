const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    startBody,
    executionIdParams,
    activityParams,
    activityEventBody
} = require('../validators/preparationExecution.validator');
const { PERMISSIONS } = require('../../domain/user/Permission');


function createPreparationExecutionRoutes(preparationExecutionController, routeGuards) {
    const router = express.Router();

    router.use(routeGuards.authenticate);

    router.post(
        '/',
        routeGuards.requirePermission(PERMISSIONS.RECORD_PREPARATION_PROGRESS),
        routeGuards.audit({
            action: 'EXECUTION_STARTED',
            targetType: 'preparation_execution',
            targetId: (req, body) => body.id ?? null,
            details: (req, body) => ({
                workItemId: req.body?.workItemId ?? null,
                planId: body.plan?.planId ?? null,
                departures: Array.isArray(body.departures) ? body.departures.map((departure) => departure.field) : []
            })
        }),
        validate({ body: startBody }),
        preparationExecutionController.start
    );

    router.post(
        '/:executionId/activities/:activity/events',
        routeGuards.requirePermission(PERMISSIONS.RECORD_PREPARATION_PROGRESS),
        routeGuards.audit({
            action: 'EXECUTION_ACTIVITY_RECORDED',
            targetType: 'preparation_execution',
            targetId: (req) => req.params.executionId ?? null,
            details: (req) => ({
                activity: typeof req.params.activity === 'string' ? req.params.activity.toUpperCase() : null,
                type: req.body?.type ?? null,
                operationId: req.body?.operationId ?? null,
                source: req.body?.source ?? 'STAFF'
            })
        }),
        validate({ params: activityParams, body: activityEventBody }),
        preparationExecutionController.recordActivityEvent
    );

    router.get(
        '/:executionId',
        routeGuards.requirePermission(PERMISSIONS.VIEW_ORDERS_AND_QUEUE),
        validate({ params: executionIdParams }),
        preparationExecutionController.get
    );

    return router;
}

module.exports = createPreparationExecutionRoutes;