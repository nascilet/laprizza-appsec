
const Joi = require('joi');

const { referenceCode } = require('./identifiers');

const pizzaComponentTypeIdParams = Joi.object({
    code: referenceCode.required()
});

const pizzaComponentTypeFields = {
    name: Joi.string().trim().min(1),
    assemblyOrder: Joi.number().integer().min(1).strict(),
    minComponents: Joi.number().integer().min(0).strict(),
    maxComponents: Joi.number().integer().min(0).allow(null).strict()
};

const createPizzaComponentTypeBody = Joi.object({
    ...pizzaComponentTypeFields,
    name: pizzaComponentTypeFields.name.required(),
    assemblyOrder: pizzaComponentTypeFields.assemblyOrder.required(),
    minComponents: pizzaComponentTypeFields.minComponents.required(),
    // Optional: obtained from the name; never changed afterwards.
    code: referenceCode
});

const updatePizzaComponentTypeBody =
    Joi.object(pizzaComponentTypeFields).min(1);

const searchPizzaComponentTypesQuery = Joi.object({
    name: Joi.string().trim().min(1)
});

module.exports = {
    pizzaComponentTypeIdParams,
    createPizzaComponentTypeBody,
    updatePizzaComponentTypeBody,
    searchPizzaComponentTypesQuery
};
