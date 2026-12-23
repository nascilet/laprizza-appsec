const Joi = require('joi');

const { slug } = require('./identifiers');

const configurationId = Joi.object({
    code: slug
        .required()
        .messages({
            'string.base': 'O identificador tem de ser uma string.',
            'any.required': 'O identificador da configuração é obrigatório.'
        })
}).unknown(false);

const configurationRevision = Joi.object({
    code: slug.required(),
    revision: Joi.number().integer().min(1).required()
}).unknown(false);

// Leave layout validation to the domain.
const configurationContent = Joi.object()
    .unknown(true)
    .required()
    .messages({
        'object.base': 'O conteúdo da configuração tem de ser um objeto JSON.',
        'any.required': 'O conteúdo da configuração é obrigatório.'
    });

const createConfiguration = Joi.object({
    name: Joi.string()
        .trim()
        .min(1)
        .required()
        .messages({
            'string.base': 'O nome tem de ser uma string.',
            'string.empty': 'O nome da configuração não pode estar vazio.',
            'any.required': 'O nome da configuração é obrigatório.'
        }),

    content: configurationContent
}).unknown(false);

const importConfiguration = Joi.object({
    content: Joi.object({
        name: Joi.string()
            .trim()
            .min(1)
            .required()
            .messages({
                'string.base': 'O nome da configuração tem de ser uma string.',
                'string.empty': 'O nome da configuração não pode estar vazio.',
                'any.required': 'O JSON importado tem de conter um nome.'
            })
    })
        .unknown(true)
        .required()
        .messages({
            'object.base': 'O conteúdo importado tem de ser um objeto JSON.',
            'any.required': 'O conteúdo da configuração é obrigatório.'
        })
}).unknown(false);

const updateConfiguration = Joi.object({
    name: Joi.string()
        .trim()
        .min(1)
        .required()
        .messages({
            'string.base': 'O nome tem de ser uma string.',
            'string.empty': 'O nome da configuração não pode estar vazio.',
            'any.required': 'O nome da configuração é obrigatório.'
        }),

    content: configurationContent
}).unknown(false);

module.exports = {
    configurationRevision,
    configurationId,
    createConfiguration,
    importConfiguration,
    updateConfiguration
};
