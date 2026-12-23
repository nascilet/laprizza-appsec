const mongoose = require('mongoose');

// WEB07: forecast executions. Inputs and result are stored as received, so a
// later change to the forecast, stock, BOM or supplier scenario never changes
// the meaning of an execution.
const planningExecutionSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        forecastId: { type: String, required: true },
        referenceDate: { type: String, required: true },
        status: {
            type: String,
            required: true,
            enum: ['RUNNING', 'COMPLETED', 'FAILED']
        },
        inputs: { type: mongoose.Schema.Types.Mixed, required: true },
        result: { type: mongoose.Schema.Types.Mixed, default: null },
        error: { type: mongoose.Schema.Types.Mixed, default: null },
        startedAt: { type: Date, required: true },
        finishedAt: { type: Date, default: null }
    },
    {
        versionKey: false,
        minimize: false
    }
);

// At most one RUNNING execution per forecast: prevents duplicate submissions.
planningExecutionSchema.index(
    { forecastId: 1 },
    {
        unique: true,
        partialFilterExpression: { status: 'RUNNING' },
        name: 'one_running_execution_per_forecast'
    }
);

planningExecutionSchema.index({ forecastId: 1, startedAt: -1 });
planningExecutionSchema.index({ startedAt: -1 });

module.exports =
    mongoose.models.PlanningExecution ||
    mongoose.model('PlanningExecution', planningExecutionSchema);
