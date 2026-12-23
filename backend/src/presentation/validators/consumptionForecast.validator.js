const Joi = require('joi');

const { opaqueId } = require('./identifiers');

const ConsumptionForecast = require('../../domain/consumptionForecast/ConsumptionForecast');

const MAX_ENTRIES = 10000;

const consumptionForecastIdParams = Joi.object({
    id: opaqueId.required()
});

// Structure only: dates, period, duplicates and product references are
// validated by the domain and the application layer (domain 4.13).
const forecastEntry = Joi.object({
    date: Joi.string().required(),
    productId: Joi.string().trim().min(1).required(),
    pizzaSizeCode: Joi.string().trim().min(1).allow(null),
    quantity: Joi.number().strict().required()
});

const consumptionForecastBody = Joi.object({
    name: Joi.string().trim().min(1).max(ConsumptionForecast.NAME_MAX_LENGTH).required(),
    startDate: Joi.string().required(),
    endDate: Joi.string().required(),
    entries: Joi.array().items(forecastEntry).max(MAX_ENTRIES).required()
});

const consumptionForecastUpdateBody = consumptionForecastBody.keys({
    version: Joi.number().integer().min(1).strict()
});

module.exports = {
    consumptionForecastIdParams,
    consumptionForecastBody,
    consumptionForecastUpdateBody
};
