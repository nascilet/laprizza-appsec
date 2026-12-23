'use strict';

const Joi = require('joi');

const { opaqueId } = require('./identifiers');

const createInvitationSchema = Joi.object({
    email: Joi.string()
        .trim()
        .lowercase()
        .email()
        .required()
        .messages({
            'string.email': 'O email indicado não é válido.',
            'any.required': 'O email é obrigatório.'
        })
});

const acceptInvitationSchema = Joi.object({
    token: Joi.string()
        .pattern(/^[a-fA-F0-9]{64}$/)
        .required()
        .messages({
            'string.pattern.base': 'O token do convite não é válido.',
            'any.required': 'O token do convite é obrigatório.'
        }),
    // AA07: as regras da password são validadas no domínio (AA01).
    password: Joi.string()
        .messages({
            'string.base': 'A password tem de ser texto.'
        })
});

const invitationIdSchema = Joi.object({
    id: opaqueId
        .required()
        .messages({
            'string.pattern.base': 'O identificador do convite não é válido.',
            'string.max': 'O identificador do convite não é válido.',
            'any.required': 'O identificador do convite é obrigatório.'
        })
});

module.exports = {
    createInvitationSchema,
    acceptInvitationSchema,
    invitationIdSchema
};