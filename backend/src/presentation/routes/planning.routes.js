
const express = require('express');
const crypto = require('node:crypto');

const validate = require('../middleware/validate.middleware');
const { preparationQueueQuery } = require('../validators/order.validator');
const { resourcesQuery } = require('../validators/kitchenResource.validator');
const { snapshotIdParams } = require('../validators/preparationSchedule.validator');

function secureEqual(a, b) {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');

  return (
    left.length === right.length &&
    crypto.timingSafeEqual(left, right)
  );
}

// AA09 (ADR-0037): the identity the AI planning service presents. Invalid
// credentials are recorded as a failed service authentication.
const PLANNING_SERVICE = 'planning-service';

function requireAiService(recorder) {
  return (req, res, next) => {
    const expected = process.env.BACKEND_SERVICE_TOKEN;

    if (!expected) {
      return res.status(503).json({
        code: 'NOT_CONFIGURED',
        message:
          'Planning service authentication is not configured'
      });
    }

    const supplied = req.get('authorization') || '';

    if (!secureEqual(supplied, `Bearer ${expected}`)) {
      recorder?.record(req, {
        type: 'authentication',
        status: 401,
        reason: 'service_authentication_failed',
        outcome: 'FAILURE',
        action: 'SERVICE_AUTHENTICATION',
        actorKind: 'ANONYMOUS',
        code: 'UNAUTHORIZED',
        details: { service: PLANNING_SERVICE }
      });

      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Invalid service credentials'
      });
    }

    return next();
  };
}

// AA09: an authenticated access of the AI service, with its outcome.
function recordServiceAccess(recorder, action, targetType, targetId) {
  return (req, res, next) => {
    if (recorder) {
      // The request as it arrived: Express resets baseUrl and params when an
      // error leaves the router.
      const view = {
        method: req.method,
        baseUrl: req.baseUrl,
        path: req.path,
        ip: req.ip,
        correlationId: req.correlationId ?? null,
        get: (name) => req.get(name)
      };
      const target = targetId(req);

      res.on('finish', () => recorder.record(view, {
        type: 'service_access',
        status: res.statusCode,
        reason: action.toLowerCase(),
        outcome: res.statusCode < 400 ? 'SUCCESS' : 'FAILURE',
        action,
        actorKind: 'SERVICE',
        targetType,
        targetId: target,
        details: { service: PLANNING_SERVICE }
      }));
    }

    next();
  };
}

function createPlanningRoutes(
  planningDatasetController,
  preparationQueueController,
  kitchenResourceController,
  preparationScheduleController,
  securityEventRecorder = null
) {
  const router = express.Router();

  router.use(requireAiService(securityEventRecorder));

  // AI06: offers of a confirmed supplier scenario, in the AI service format.
  router.get(
    '/supplier-scenarios/:id/offers',
    planningDatasetController.getSupplierScenarioOffers
  );

  // BCK12: pizzas to plan, without any client reference.
  if (preparationQueueController) {
    router.get(
      '/preparation-queue',
      validate({ query: preparationQueueQuery }),
      preparationQueueController.list
    );
  }

  // BCK13: active kitchen revision, resources, availability and timing rules.
  if (kitchenResourceController) {
    router.get(
      '/preparation-definitions',
      validate({ query: resourcesQuery }),
      kitchenResourceController.preparationDefinitions
    );
  }

  // AI07: the immutable planning input snapshot of one schedule request.
  if (preparationScheduleController) {
    router.get(
      '/schedule-inputs/:snapshotId',
      // AA09: the AI service read the inputs of one plan request.
      recordServiceAccess(securityEventRecorder, 'PLANNING_INPUTS_READ', 'planning_input_snapshot', req => req.params.snapshotId),
      validate({ params: snapshotIdParams }),
      preparationScheduleController.scheduleInputs
    );
  }

  router.get('/:dataset', planningDatasetController.getDataset);

  return router;
}

module.exports = createPlanningRoutes;
