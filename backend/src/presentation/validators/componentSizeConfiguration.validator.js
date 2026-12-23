const Joi = require('joi');

const { referenceCode } = require('./identifiers');

const productId = Joi.string().guid({
    version: ['uuidv4']
}).required();

const pizzaSizeCode = referenceCode.required();

const productParams = Joi.object({
    productId
});

const productAndPizzaSizeParams = Joi.object({
    productId,
    pizzaSizeCode
});

const componentSizeConfigurationBody = Joi.object({
    price: Joi.number()
        .min(0)
        .strict()
        .required(),

    stockUnitsConsumed: Joi.number()
        .integer()
        .min(0)
        .max(Number.MAX_SAFE_INTEGER)
        .strict()
        .allow(null)
});

module.exports = {
    productParams,
    productAndPizzaSizeParams,
    componentSizeConfigurationBody
};