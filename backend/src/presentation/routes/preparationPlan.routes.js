const express = require('express');

const validate = require('../middleware/validate.middleware');
const { planIdParams, transitionBody, activationBody, revisionBody, listQuery } = require('../validators/preparationPlan.validator');
const { PERMISSIONS } = require('../../domain/user/Permission');

// BCK14 (ADR-0034): the Manager lists, saves and activates plans; the Manager
// and Restaurant Staff read the Active plans (AA08). BCK15 (ADR-0035): the
// Manager finds missing work, previews an activation and revises Active plans.
// WEB11 (ADR-0036): the Manager reads the input snapshot of a plan.
function createPreparationPlanRoutes(preparationPlanController, routeGuards) {
    const router = express.Router();
    const manage = routeGuards.requirePermission(PERMISSIONS.MANAGE_PREPARATION_PLANS);

    router.use(routeGuards.authenticate);

    router.get(
        '/active',
        routeGuards.requirePermission(PERMISSIONS.VIEW_ACTIVE_PLAN),
        preparationPlanController.getActive
    );

    router.get('/', manage, validate({ query: listQuery }), preparationPlanController.list);

    router.get('/missing-work', manage, preparationPlanController.missingWork);

    router.get('/:planId', manage, validate({ params: planIdParams }), preparationPlanController.get);

    router.get('/:planId/impact', manage, validate({ params: planIdParams }), preparationPlanController.impact);

    router.get('/:planId/inputs', manage, validate({ params: planIdParams }), preparationPlanController.inputs);

    // AA09 (ADR-0037): plan changes, with their outcome.
    const planChange = (action, details = null) => routeGuards.audit({
        action,
        targetType: 'preparation_plan',
        targetId: req => req.params.planId,
        details
    });

    router.post(
        '/:planId/revisions',
        manage,
        routeGuards.audit({
            action: 'PLAN_REVISION_PROPOSED',
            targetType: 'preparation_plan',
            targetId: (req, body) => body.planId ?? null,
            details: req => ({ revisionOf: req.params.planId })
        }),
        validate({ params: planIdParams, body: revisionBody }),
        preparationPlanController.revise
    );

    router.post(
        '/:planId/save',
        manage,
        planChange('PLAN_SAVED', req => ({ version: req.body?.version })),
        validate({ params: planIdParams, body: transitionBody }),
        preparationPlanController.save
    );

    router.post(
        '/:planId/activation',
        manage,
        planChange('PLAN_ACTIVATED', req => ({ version: req.body?.version, supersedes: req.body?.supersedes, reason: req.body?.reason })),
        validate({ params: planIdParams, body: activationBody }),
        preparationPlanController.activate
    );

    return router;
}

module.exports = createPreparationPlanRoutes;
