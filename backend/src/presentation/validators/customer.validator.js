const Joi = require('joi');

const { customerNumber } = require('./identifiers');
const { parsePhoneNumberFromString } = require('libphonenumber-js');

const Address = require('../../domain/customer/Address');
const Customer = require('../../domain/customer/Customer');

const phoneNumberSchema = Joi.string()
    .trim()
    .custom((value, helpers) => {
        const phoneNumber = parsePhoneNumberFromString(value, 'PT');

        if (!phoneNumber || !phoneNumber.isValid()) {
            return helpers.error('string.phone');
        }

        return phoneNumber.number;
    }, 'Validação do número de telefone')
    .messages({
        'string.phone': 'O número de telefone não é válido.'
    });

// No default: on a partial update an omitted field must keep its stored value.
const dietaryRestrictionsSchema = Joi.array()
    .items(
        Joi.string()
            .trim()
            .min(1)
    );

const addressSchema = Joi.object({
    street: Joi.string().trim().min(1).max(Address.STREET_MAX_LENGTH).required(),
    city: Joi.string().trim().min(1).max(Address.CITY_MAX_LENGTH).required(),
    postalCode: Joi.string().trim().min(1).max(Address.POSTAL_CODE_MAX_LENGTH).required()
}).unknown(false);

const addressesSchema = Joi.array()
    .items(addressSchema)
    .max(Customer.MAX_ADDRESSES);

const updateCustomerSchema = Joi.object({
    phoneNumber: phoneNumberSchema,

    dietaryRestrictions: dietaryRestrictionsSchema,

    addresses: addressesSchema
})
    .min(1)
    .unknown(false);

// The Customer also gives or withdraws the consent for their own restrictions.
const updateMyCustomerSchema = updateCustomerSchema.keys({
    dietaryConsent: Joi.boolean().strict()
});

// The customer number is the identity of a Customer (ADR-0024).
const customerIdParamsSchema = Joi.object({
    customerNumber: customerNumber.required()
})
    .unknown(false);

const listCustomersQuerySchema = Joi.object({
    name: Joi.string()
        .trim()
        .min(1),

    email: Joi.string()
        .trim()
        .email(),

    phoneNumber: Joi.string()
        .trim()
        .custom((value, helpers) => {
            const phoneNumber = parsePhoneNumberFromString(value, 'PT');

            if (!phoneNumber || !phoneNumber.isValid()) {
                return helpers.error('string.phone');
            }

            return phoneNumber.number;
        }, 'Validação do número de telefone')
        .messages({
            'string.phone': 'O número de telefone não é válido.'
        })
})
    // Filters are optional: without any, every customer is listed (BCK02, WEB05).
    .unknown(false);

const marketingConsentSchema = Joi.object({
    granted: Joi.boolean().strict().required()
}).unknown(false);

module.exports = {
    addressesSchema,
    marketingConsentSchema,
    updateCustomerSchema,
    updateMyCustomerSchema,
    customerIdParamsSchema,
    listCustomersQuerySchema
};
