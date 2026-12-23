
'use strict';

const Joi = require('joi');

const resourceCategory = Joi.object({
    category: Joi.string()
        .valid(
            'operational-documents',
            'project-reports',
            'manuals'
        )
        .required()
        .messages({
            'string.base': 'The category must be a string.',
            'any.only': 'Invalid shared resource category.',
            'any.required': 'The category is required.'
        })
}).unknown(false);

const resourceId = Joi.object({
    id: Joi.string()
        .guid({
            version: ['uuidv4']
        })
        .required()
        .messages({
            'string.guid': 'Invalid shared resource identifier.',
            'any.required': 'The resource identifier is required.'
        })
}).unknown(false);

module.exports = {
    resourceCategory,
    resourceId
};
