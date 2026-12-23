const mongoose = require('mongoose');

const forecastEntrySchema = new mongoose.Schema(
    {
        date: { type: String, required: true },
        productId: { type: String, required: true },
        pizzaSizeCode: { type: String, default: null },
        quantity: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: 'Forecast quantities must be non-negative integers.'
            }
        }
    },
    { _id: false }
);

// WEB07: daily consumption forecast. `version` is the business version used
// by planning executions, not the Mongoose `__v`.
const consumptionForecastSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        name: { type: String, required: true, trim: true },
        startDate: { type: String, required: true },
        endDate: { type: String, required: true },
        version: { type: Number, required: true, min: 1 },
        entries: { type: [forecastEntrySchema], default: [] }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

consumptionForecastSchema.index({ updatedAt: -1 });

module.exports =
    mongoose.models.ConsumptionForecast ||
    mongoose.model('ConsumptionForecast', consumptionForecastSchema);
