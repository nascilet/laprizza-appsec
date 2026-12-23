const Joi = require('joi');

const { opaqueId, referenceCode } = require('./identifiers');

// AI07: algorithm names follow the planning contract; the planning service
// rejects names it does not implement (AI12 adds its heuristics there).
const algorithmId = Joi.string().pattern(/^[A-Z][A-Z0-9_]{1,39}$/);

// The planning request must answer before the back-end timeout to the
// planning service (PLANNING_TIMEOUT_MS, 30 s by default).
const computationBudget = Joi.object({
    maxMillis: Joi.number().integer().min(100).max(25000).required(),
    maxItems: Joi.number().integer().min(1).max(10)
});

// AI08/VIS10: simulated special pizzas, in the shape of an order line. They
// are validated with the catalogue rules of BCK12 but never become orders.
const simulatedPizza = Joi.object({
    kind: Joi.string().trim().required(),
    productId: opaqueId,
    sourceProductId: opaqueId,
    components: Joi.array().items(opaqueId).max(30),
    pizzaSizeCode: referenceCode,
    quantity: Joi.number().integer().min(1).max(5).default(1)
});

const scheduleRequestBody = Joi.object({
    horizonSeconds: Joi.number().integer().min(60).max(86400).default(3600),
    algorithm: Joi.object({
        id: algorithmId.required(),
        parameters: Joi.object().unknown(true).default({})
    }).required(),
    computationBudget: computationBudget.when('algorithm.id', {
        is: 'EXHAUSTIVE',
        then: Joi.required()
    }),
    // AI08: the previous result to revise; its structure is checked against
    // the planning contract before it is sent to the planning service.
    baseline: Joi.object().unknown(true),
    simulatedPizzas: Joi.array().items(simulatedPizza).max(5).default([])
});

const snapshotIdParams = Joi.object({
    snapshotId: Joi.string().pattern(/^PIS-[0-9a-f-]{36}$/).required()
});

module.exports = {
    scheduleRequestBody,
    snapshotIdParams
};
