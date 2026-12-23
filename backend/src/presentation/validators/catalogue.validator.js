const Joi = require('joi');

const catalogueProductIdParams = Joi.object({
    id: Joi.string().guid({
        version: ['uuidv4']
    }).required()
});

const searchCatalogueQuery = Joi.object({
    name: Joi.string().trim().min(1),
    categoryCode: Joi.string().trim().min(1),

    limit: Joi.string().pattern(
        /^(?:[1-9]|[1-9]\d|100)$/
    ),

    skip: Joi.string().pattern(
        /^(?:0|[1-9]\d*)$/
    )
});

module.exports = {
    catalogueProductIdParams,
    searchCatalogueQuery
};