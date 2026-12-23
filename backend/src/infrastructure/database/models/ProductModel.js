
const mongoose = require('mongoose');

const sellingInformationSchema = new mongoose.Schema(
    {
        price: {
            type: Number,
            required: true,
            min: 0
        },

        stockUnitsConsumed: {
            type: Number,
            default: null,
            min: 0,
            validate: {
                validator: value =>
                    value === null || Number.isSafeInteger(value),
                message: 'Stock units consumed must be a non-negative safe integer.'
            }
        }
    },
    {
        _id: false
    }
);

const recipeItemSchema = new mongoose.Schema(
    {
        productId: {
            type: String,
            required: true
        },

        quantity: {
            type: Number,
            required: true,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: 'Recipe item quantity must be a positive safe integer.'
            }
        }
    },
    {
        _id: false
    }
);

const recipeSchema = new mongoose.Schema(
    {
        items: {
            type: [recipeItemSchema],
            required: true
        }
    },
    {
        _id: false
    }
);

const stockInformationSchema = new mongoose.Schema(
    {
        stockUnits: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: 'Stock units must be a non-negative safe integer.'
            }
        }
    },
    {
        _id: false
    }
);

const componentSizeConfigurationSchema = new mongoose.Schema(
    {
        pizzaSizeCode: {
            type: String,
            required: true
        },

        price: {
            type: Number,
            required: true,
            min: 0
        },

        stockUnitsConsumed: {
            type: Number,
            default: null,
            min: 0,
            validate: {
                validator: value =>
                    value === null || Number.isSafeInteger(value),
                message: 'Stock units consumed must be a non-negative safe integer.'
            }
        }
    },
    {
        _id: false
    }
);

// Mirrors the PizzaConfiguration domain class.
const defaultPizzaConfigurationSchema = new mongoose.Schema(
    {
        components: {
            type: [String],
            required: true,
            validate: [
                {
                    validator: value =>
                        Array.isArray(value) &&
                        value.every(
                            id =>
                                typeof id === 'string' &&
                                id.trim().length > 0 &&
                                id === id.trim()
                        ),
                    message:
                        'Pizza configuration components must contain valid, non-empty identifiers.'
                },
                {
                    validator: value =>
                        Array.isArray(value) &&
                        new Set(value).size === value.length,
                    message:
                        'The same pizza component cannot occur more than once in a pizza configuration.'
                }
            ]
        }
    },
    {
        _id: false,
        strict: 'throw'
    }
);

const schema = new mongoose.Schema(
    {
        _id: {
            type: String,
            required: true
        },

        name: {
            type: String,
            required: true,
            trim: true
        },

        description: {
            type: String,
            required: true,
            trim: true
        },

        categoryCode: {
            type: String,
            required: true
        },

        allergenCodes: {
            type: [String],
            default: []
        },

        isSellable: {
            type: Boolean,
            required: true,
            default: false
        },

        sellingInformation: {
            type: sellingInformationSchema,
            default: null
        },

        stockInformation: {
            type: stockInformationSchema,
            default: null
        },

        pizzaComponentTypeCode: {
            type: String,
            default: null
        },

        active: {
            type: Boolean,
            required: true,
            default: true
        },

        defaultPizzaConfiguration: {
            type: defaultPizzaConfigurationSchema,
            default: null
        },

        componentSizeConfigurations: {
            type: [componentSizeConfigurationSchema],
            default: []
        },

        productionMode: {
            type: String,
            enum: ['INTERNAL', 'PURCHASED', null],
            default: null
        },

        // Measure of the stock units; null only for predefined pizzas.
        measurementUnit: {
            type: String,
            enum: ['UNIT', 'G', 'ML', null],
            default: null
        },

        recipe: {
            type: recipeSchema,
            default: null
        }
    },
    {
        timestamps: true,
        minimize: false
    }
);

schema.index({ categoryCode: 1, active: 1 });
schema.index({ name: 1 });

schema.index({
    'componentSizeConfigurations.pizzaSizeCode': 1
});

schema.index({
    'recipe.items.productId': 1
});

module.exports =
    mongoose.models.Product ||
    mongoose.model('Product', schema);
