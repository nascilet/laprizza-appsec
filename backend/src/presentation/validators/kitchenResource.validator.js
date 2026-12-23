const Joi = require('joi');

const { opaqueId } = require('./identifiers');

// Structure only (ADR-0007): intervals, slots and reasons are checked by the domain.
const resourceIdParams = Joi.object({
    resourceId: Joi.string().max(40).required()
});

const changeIdParams = Joi.object({
    changeId: opaqueId.required()
});

const availabilityChangeBody = Joi.object({
    from: Joi.date().iso().required(),
    to: Joi.date().iso().allow(null),
    unavailableSlots: Joi.number().allow(null),
    reason: Joi.string().allow('').required()
});

const revocationBody = Joi.object({
    reason: Joi.string().allow('').required()
});

const resourcesQuery = Joi.object({
    from: Joi.date().iso(),
    to: Joi.date().iso(),
    includeRevoked: Joi.boolean()
});

const timingRulesVersionParams = Joi.object({
    version: Joi.string().pattern(/^(TR-\d{3,}|active)$/).required()
});

const timingRulesBody = Joi.object({
    assembly: Joi.object().unknown(true).required(),
    cooking: Joi.object().unknown(true).required(),
    componentTypeRoles: Joi.object().unknown(true).required(),
    activities: Joi.array().items(Joi.object().unknown(true))
});

module.exports = {
    resourceIdParams,
    changeIdParams,
    availabilityChangeBody,
    revocationBody,
    resourcesQuery,
    timingRulesVersionParams,
    timingRulesBody
};
