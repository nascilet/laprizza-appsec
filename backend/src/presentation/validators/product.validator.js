
const Joi = require('joi');

const identifier = Joi.string().trim().min(1);

const productIdParams = Joi.object({
    id: Joi.string().guid({
        version: ['uuidv4']
    }).required()
});

const stockUnits = Joi.number()
    .integer()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER)
    .strict();

const sellingInformationSchema = Joi.object({
    price: Joi.number()
        .min(0)
        .strict()
        .required(),

    stockUnitsConsumed: stockUnits.allow(null)
});

const recipeSchema = Joi.object({
    items: Joi.array()
        .items(Joi.object({
            productId: identifier.required(),
            quantity: stockUnits.min(1).required()
        }))
        .min(1)
        .unique('productId')
        .required()
});

const stockInformationSchema = Joi.object({
    stockUnits: stockUnits.required()
});

const productFields = {
    name: Joi.string().trim().min(1),
    description: Joi.string().trim().min(1),
    categoryCode: identifier,

    allergenCodes: Joi.array()
        .items(identifier)
        .unique(),

    isSellable: Joi.boolean().strict(),

    sellingInformation: sellingInformationSchema.allow(null),

    stockInformation: stockInformationSchema.allow(null),

    pizzaComponentTypeCode: identifier.allow(null),

    productionMode: Joi.string()
        .valid('INTERNAL', 'PURCHASED')
        .allow(null),

    recipe: recipeSchema.allow(null),

    measurementUnit: Joi.string()
        .valid('UNIT', 'G', 'ML')
};

// Only on updates: the stock consumed in each configured pizza size when
// stock control starts for a pizza component.
const componentSizeStockUnitsSchema = Joi.array()
    .items(Joi.object({
        pizzaSizeCode: identifier.required(),
        stockUnitsConsumed: stockUnits.required()
    }))
    .min(1)
    .unique('pizzaSizeCode');

const createProductBody = Joi.object({
    ...productFields,

    name: productFields.name.required(),
    description: productFields.description.required(),
    categoryCode: productFields.categoryCode.required()
});

const updateProductBody = Joi.object({
    ...productFields,
    componentSizeStockUnits: componentSizeStockUnitsSchema
})
    .min(1);

const searchProductsQuery = Joi.object({
    name: Joi.string().trim().min(1),
    categoryCode: identifier,
    allergenCode: identifier,
    pizzaComponentTypeCode: identifier,

    isSellable: Joi.string().valid('true', 'false'),
    stockControlled: Joi.string().valid('true', 'false'),
    isPizzaComponent: Joi.string().valid('true', 'false'),
    isPredefinedPizza: Joi.string().valid('true', 'false'),
    active: Joi.string().valid('true', 'false'),

    limit: Joi.string().pattern(
        /^(?:[1-9]|[1-9]\d|100)$/
    ),

    skip: Joi.string().pattern(
        /^(?:0|[1-9]\d*)$/
    ).custom((value, helpers) => {
        if (!Number.isSafeInteger(Number(value))) {
            return helpers.error('any.invalid');
        }

        return value;
    })
}).custom((value, helpers) => {
    if (
        value.pizzaComponentTypeCode !== undefined &&
        value.isPizzaComponent === 'false'
    ) {
        return helpers.error('any.invalid');
    }

    return value;
});

module.exports = {
    productIdParams,
    createProductBody,
    updateProductBody,
    searchProductsQuery
};
