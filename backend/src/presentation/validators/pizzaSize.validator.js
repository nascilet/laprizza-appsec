const Joi = require('joi');

const PizzaSize = require('../../domain/pizzaSize/PizzaSize');
const { referenceCode } = require('./identifiers');

const pizzaSizeIdParams = Joi.object({
    code: referenceCode.required()
});

const searchPizzaSizesQuery = Joi.object({
    name: Joi.string().trim().min(1).max(PizzaSize.NAME_MAX_LENGTH)
});

const pizzaSizeBody = Joi.object({
    name: Joi.string().trim().min(1).max(PizzaSize.NAME_MAX_LENGTH).required()
});

// The code is optional (obtained from the name) and never changes afterwards.
const createPizzaSizeBody = pizzaSizeBody.keys({
    code: referenceCode
});

module.exports = {
    pizzaSizeIdParams,
    searchPizzaSizesQuery,
    pizzaSizeBody,
    createPizzaSizeBody
};