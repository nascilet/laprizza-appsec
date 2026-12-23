const Joi = require('joi');

const resourceId = Joi.string().trim().max(40).pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const startBody = Joi.object({
    workItemId: Joi.string().pattern(/^ORD-\d{6,}-\d{2,}$/).required(),
    assemblyResourceId: resourceId.required(),
    ovenResourceId: resourceId,
    ovenSlot: Joi.number().integer().min(1).max(20).when('ovenResourceId', {
        is: Joi.exist(),
        then: Joi.required(),
        otherwise: Joi.forbidden()
    }),
    reason: Joi.string().trim().min(3).max(500)
});

const executionIdParams = Joi.object({
    executionId: Joi.string().pattern(/^EXE-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/).required()
});

const activityParams = Joi.object({
    executionId: executionIdParams.extract('executionId'),
    activity: Joi.string().valid('assembly', 'cooking').required()
});

const activityEventBody = Joi.object({
    operationId: Joi.string().guid().required(),
    type: Joi.string().valid('START', 'COMPLETE').required(),
    version: Joi.number().integer().min(0).required(),
    source: Joi.string().valid('STAFF', 'VIEWER').default('STAFF'),
    mode: Joi.when('source', {
        is: 'VIEWER',
        then: Joi.string().valid('OPERATIONAL').required(),
        otherwise: Joi.forbidden()
    }),
    occurredAt: Joi.when('source', {
        is: 'VIEWER',
        then: Joi.forbidden(),
        otherwise: Joi.date().iso()
    }),
    resourceId: Joi.when('type', { is: 'START', then: resourceId, otherwise: Joi.forbidden() }),
    ovenSlot: Joi.when('type', { is: 'START', then: Joi.number().integer().min(1).max(20), otherwise: Joi.forbidden() }),
    reason: Joi.when('type', { is: 'START', then: Joi.string().trim().min(3).max(500), otherwise: Joi.forbidden() })
});

module.exports = { startBody, executionIdParams, activityParams, activityEventBody };