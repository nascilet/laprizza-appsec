const Joi = require('joi');

const identifier = Joi.string().trim().min(1).max(100);

const isoDate = Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .custom((value, helpers) => {
        const date = new Date(`${value}T00:00:00Z`);

        if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
            return helpers.error('any.invalid');
        }

        return value;
    })
    .messages({
        'string.pattern.base': '{{#label}} must be a date in the format YYYY-MM-DD',
        'any.invalid': '{{#label}} must be a valid date'
    });

const bomCalculationBody = Joi.object({
    scenarioId: identifier,
    orderIds: Joi.array().items(identifier.required()).min(1)
});

const requirementsCalculationBody = Joi.object({
    forecastId: identifier.required(),
    referenceDate: isoDate
});

module.exports = {
    bomCalculationBody,
    requirementsCalculationBody
};
