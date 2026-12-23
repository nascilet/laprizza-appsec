
'use strict';

const Joi = require('joi');

const { referenceCode } = require('./identifiers');

const createProductCategorySchema = Joi.object({
    name: Joi.string()
        .trim()
        .min(2)
        .max(100)
        .required()
        .messages({
            'string.base': 'Category name must be a string.',
            'string.empty': 'Category name is required.',
            'string.min': 'Category name must have at least 2 characters.',
            'string.max': 'Category name cannot exceed 100 characters.',
            'any.required': 'Category name is required.'
        }),

    description: Joi.string()
        .trim()
        .max(500)
        .allow('')
        .default('')
        .messages({
            'string.base': 'Description must be a string.',
            'string.max': 'Description cannot exceed 500 characters.'
        }),

    forPredefinedPizzas: Joi.boolean()
        .strict()
        .default(false)
        .messages({
            'boolean.base': 'forPredefinedPizzas must be a boolean.'
        }),

    // Optional: obtained from the name; never changed afterwards.
    code: referenceCode
}).unknown(false);

const updateProductCategorySchema = Joi.object({
    name: Joi.string()
        .trim()
        .min(2)
        .max(100)
        .messages({
            'string.base': 'Category name must be a string.',
            'string.empty': 'Category name cannot be empty.',
            'string.min': 'Category name must have at least 2 characters.',
            'string.max': 'Category name cannot exceed 100 characters.'
        }),

    description: Joi.string()
        .trim()
        .max(500)
        .allow('')
        .messages({
            'string.base': 'Description must be a string.',
            'string.max': 'Description cannot exceed 500 characters.'
        }),

    forPredefinedPizzas: Joi.boolean()
        .strict()
        .messages({
            'boolean.base': 'forPredefinedPizzas must be a boolean.'
        })
})
    .min(1)
    .unknown(false)
    .messages({
        'object.min': 'At least one field must be provided for update.'
    });

const listProductCategoriesSchema = Joi.object({
    name: Joi.string()
        .trim()
        .max(100)
        .messages({
            'string.base': 'Name filter must be a string.',
            'string.max': 'Name filter cannot exceed 100 characters.'
        }),

    description: Joi.string()
        .trim()
        .max(500)
        .messages({
            'string.base': 'Description filter must be a string.',
            'string.max': 'Description filter cannot exceed 500 characters.'
        })
}).unknown(false);

const productCategoryIdSchema = Joi.object({
    code: referenceCode
        .required()
        .messages({
            'string.base': 'Category ID must be a string.',
            'any.required': 'Category ID is required.'
        })
}).unknown(false);

module.exports = {
    createProductCategorySchema,
    updateProductCategorySchema,
    listProductCategoriesSchema,
    productCategoryIdSchema
};
