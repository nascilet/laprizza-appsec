const Joi = require('joi');

const Allergen = require('../../domain/allergen/Allergen');
const { referenceCode } = require('./identifiers');

const allergenIdParams = Joi.object({
    code: referenceCode.required()
});

const searchAllergensQuery = Joi.object({
    name: Joi.string().trim().min(1).max(Allergen.NAME_MAX_LENGTH)
});

const allergenBody = Joi.object({
    name: Joi.string().trim().min(1).max(Allergen.NAME_MAX_LENGTH).required()
});

// The code is optional: by default it is obtained from the name. It never
// changes afterwards, so it is not accepted on updates.
const createAllergenBody = allergenBody.keys({
    code: referenceCode
});

module.exports = {
    allergenIdParams,
    searchAllergensQuery,
    allergenBody,
    createAllergenBody
};
