const Joi = require('joi');

const productId = Joi.string().guid({
    version: ['uuidv4']
});

const identifier = Joi.string().trim().min(1);

const components = Joi.array()
    .items(productId)
    .unique()
    .required();

const predefinedPizzaIdParams = Joi.object({
    id: productId.required()
});

const createPredefinedPizzaBody = Joi.object({
    name: Joi.string().trim().min(1).required(),
    description: Joi.string().trim().min(1).required(),
    categoryCode: identifier.required(),

    allergenCodes: Joi.array()
        .items(identifier)
        .unique(),

    components
});

const defaultPizzaConfigurationBody = Joi.object({
    components
});

module.exports = {
    predefinedPizzaIdParams,
    createPredefinedPizzaBody,
    defaultPizzaConfigurationBody
};
