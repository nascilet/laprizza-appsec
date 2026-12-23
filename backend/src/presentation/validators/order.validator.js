const Joi = require('joi');

const DeliveryMarker = require('../../domain/order/DeliveryMarker');
const { opaqueId, referenceCode } = require('./identifiers');

const MAX_COMPONENTS = 30;
const MAX_LINES = 50;

// Structure only (ADR-0007): the kind, quantities and marker format are
// business rules checked by the domain and application, which answer with
// stable error codes (ITEM_NOT_PIZZA, QUANTITY_INVALID, MARKER_INVALID).
const orderItem = Joi.object({
    kind: Joi.string().trim().required(),
    productId: opaqueId,
    sourceProductId: opaqueId,
    components: Joi.array().items(opaqueId).max(MAX_COMPONENTS),
    pizzaSizeCode: referenceCode,
    quantity: Joi.number().required()
});

const fulfilment = Joi.object({
    type: Joi.string().valid('TABLE', 'NON_TABLE').required(),
    markerCode: Joi.string().max(20).allow(null, '')
});

const orderRequestBody = Joi.object({
    items: Joi.array().items(orderItem).min(1).max(MAX_LINES).required(),
    fulfilment: fulfilment.required()
});

const orderIdParams = Joi.object({
    orderId: opaqueId.required()
});

const listOrdersQuery = Joi.object({
    status: Joi.string().valid('CONFIRMED', 'IN_PREPARATION', 'READY'),
    marker: Joi.string().trim().pattern(DeliveryMarker.PATTERN),
    from: Joi.date().iso(),
    to: Joi.date().iso(),
    limit: Joi.number().integer().min(1).max(500)
});

const preparationQueueQuery = Joi.object({
    status: Joi.string().pattern(/^(PENDING|IN_PROGRESS|COMPLETED)(,(PENDING|IN_PROGRESS|COMPLETED))*$/),
    afterSequence: Joi.number().integer().min(0),
    limit: Joi.number().integer().min(1).max(1000),
    groups: Joi.string().valid('open')
}).without('groups', ['status', 'afterSequence', 'limit']);

const markerCodeParams = Joi.object({
    markerCode: Joi.string().pattern(DeliveryMarker.PATTERN).required()
});

const releaseMarkerBody = Joi.object({
    reason: Joi.string().trim().min(1).max(300).required()
});

module.exports = {
    orderRequestBody,
    orderIdParams,
    listOrdersQuery,
    preparationQueueQuery,
    markerCodeParams,
    releaseMarkerBody
};
