
const Joi = require('joi');

const {
    searchProductsQuery
} = require('./product.validator');

const stockProductIdParams = Joi.object({
    productId: Joi.string()
        .guid({
            version: ['uuidv4']
        })
        .required()
});

const stockAdjustmentBody = Joi.object({
    quantity: Joi.number()
        .integer()
        .min(1)
        .max(Number.MAX_SAFE_INTEGER)
        .strict()
        .required()
});

const searchStockQuery =
    searchProductsQuery.keys({
        stockControlled: Joi.string()
            .valid('true')
    });

module.exports = {
    stockProductIdParams,
    stockAdjustmentBody,
    searchStockQuery
};
