const Joi = require('joi');

const { opaqueId } = require('./identifiers');
const { parsePhoneNumberFromString } = require('libphonenumber-js');
const { ROLES } = require('../../domain/user/Role');
const { addressesSchema } = require('./customer.validator');

const emailSchema = Joi.string()
    .trim()
    .lowercase()
    .email()
    .max(254)
    .required();

const passwordSchema = Joi.string()
    .min(8)
    .required();

const nameSchema = Joi.string()
    .trim()
    .min(1)
    .required();

const phoneNumberSchema = Joi.string()
    .trim()
    .custom((value, helpers) => {
        const phoneNumber =
            parsePhoneNumberFromString(value, 'PT');

        if (!phoneNumber || !phoneNumber.isValid()) {
            return helpers.error('string.phone');
        }

        return phoneNumber.number;
    }, 'Phone number validation')
    .messages({
        'string.phone': 'O número de telefone não é válido.'
    })
    .required();

const dietaryRestrictionsSchema = Joi.array()
    .items(Joi.string().trim().min(1))
    .default([]);

const registerCustomerAccountSchema = Joi.object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    phoneNumber: phoneNumberSchema,
    dietaryRestrictions: dietaryRestrictionsSchema,
    addresses: addressesSchema.default([]),
    // Optional explicit opt-in; omitting it leaves consent withdrawn (AA07).
    marketingConsent: Joi.boolean().strict().default(false),
    // Explicit consent, required to send dietary restrictions (GDP01).
    dietaryConsent: Joi.boolean().strict().default(false)
})
    .custom((value, helpers) =>
        value.dietaryRestrictions.length > 0 && !value.dietaryConsent
            ? helpers.error('any.dietaryConsent')
            : value)
    .messages({
        'any.dietaryConsent':
            'As restrições alimentares só podem ser registadas com o consentimento explícito do cliente.'
    })
    .unknown(false);

const loginUserSchema = Joi.object({
    email: emailSchema,
    password: Joi.string().required()
}).unknown(false);

// Only the name: the email identifies the account and is not changed here.
const updateCurrentUserSchema = Joi.object({
    name: nameSchema
});

const updateUserStatusSchema = Joi.object({
    active: Joi.boolean().required()
}).unknown(false);

const manageUserRolesSchema = Joi.object({
    roles: Joi.array()
        .items(
            Joi.string().valid(...Object.values(ROLES))
        )
        .min(1)
        .unique()
        .required(),

    // Needed only when the Customer role is added to an account without a
    // customer record; the record is created with this phone number.
    phoneNumber: Joi.string().trim().min(1).max(30)
}).unknown(false);

const userIdParamsSchema = Joi.object({
    id: opaqueId.required()
}).unknown(false);

module.exports = {
    registerCustomerAccountSchema,
    loginUserSchema,
    updateUserStatusSchema,
    updateCurrentUserSchema,
    manageUserRolesSchema,
    userIdParamsSchema
};
