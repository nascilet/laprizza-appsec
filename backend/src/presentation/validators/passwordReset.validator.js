const Joi = require('joi');

const {
    PASSWORD_MIN_LENGTH,
    PASSWORD_MAX_LENGTH
} = require('../../domain/user/PasswordPolicy');

const requestPasswordResetSchema = Joi.object({
    email: Joi.string()
        .trim()
        .lowercase()
        .email()
        .max(254)
        .required()
}).unknown(false);


const resetPasswordSchema = Joi.object({
    token: Joi.string()
        .hex()
        .length(64)
        .required(),
    newPassword: Joi.string()
        .min(PASSWORD_MIN_LENGTH)
        .max(PASSWORD_MAX_LENGTH)
        .required()
}).unknown(false);

module.exports = {
    requestPasswordResetSchema,
    resetPasswordSchema
};