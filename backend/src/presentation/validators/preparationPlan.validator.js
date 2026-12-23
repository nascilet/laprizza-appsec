const Joi = require('joi');

const { scheduleRequestBody } = require('./preparationSchedule.validator');

// BCK14: preparation plans (ADR-0034).
const planId = Joi.string().pattern(/^PLN-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

const planIdParams = Joi.object({
    planId: planId.required()
});

// Every transition carries the version of the plan that was read.
const transitionBody = Joi.object({
    version: Joi.number().integer().min(0).required()
});

// BCK15 (ADR-0035): superseding Active plans requires the plans confirmed in
// the impact preview and a reason; the back end checks both.
const activationBody = Joi.object({
    version: Joi.number().integer().min(0).required(),
    supersedes: Joi.array().items(planId).unique().max(50),
    reason: Joi.string().trim().min(3).max(500)
});

// BCK15: a revision uses the request of AI07 without the baseline (the back
// end takes it from the Active plan) and without simulated pizzas.
const revisionBody = scheduleRequestBody.fork(['baseline', 'simulatedPizzas'], (schema) => schema.forbidden());

const listQuery = Joi.object({
    status: Joi.string().valid('PROPOSED', 'SAVED', 'ACTIVE', 'SUPERSEDED'),
    from: Joi.date().iso(),
    to: Joi.date().iso(),
    limit: Joi.number().integer().min(1).max(100)
});

module.exports = { planIdParams, transitionBody, activationBody, revisionBody, listQuery };
