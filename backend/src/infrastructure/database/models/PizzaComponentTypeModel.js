'use strict';

const mongoose = require('mongoose');

// _id is the component type code (ADR-0024), e.g. "BASE_DOUGH".
const pizzaComponentTypeSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 1
        },

        assemblyOrder: {
            type: Number,
            required: true,
            unique: true,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: 'Assembly order must be a positive integer.'
            }
        },

        minComponents: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: 'Minimum components must be a non-negative integer.'
            }
        },

        maxComponents: {
            type: Number,
            default: null,
            validate: {
                validator: function (value) {
                    return value === null ||
                        (
                            Number.isSafeInteger(value) &&
                            value >= 0 &&
                            value >= this.minComponents
                        );
                },
                message: 'Maximum components must be null or an integer greater than or equal to minimum components.'
            }
        }
    },
    {
        timestamps: true,
        versionKey: '__v',
        optimisticConcurrency: true
    }
);

module.exports =
    mongoose.models.PizzaComponentType ||
    mongoose.model(
        'PizzaComponentType',
        pizzaComponentTypeSchema
    );