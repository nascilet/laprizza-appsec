const mongoose = require('mongoose');

// AI01: Bill of Materials calculations. Orders, inputs and result are stored
// as received, so later catalogue or stock changes never alter their meaning.
const bomCalculationSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        mode: { type: String, required: true, enum: ['SIMULATION', 'OPERATIONAL'] },
        orders: { type: mongoose.Schema.Types.Mixed, required: true },
        orderIds: { type: [String], required: true },
        status: { type: String, required: true, enum: ['RUNNING', 'COMPLETED', 'FAILED'] },
        inputs: { type: mongoose.Schema.Types.Mixed, required: true },
        result: { type: mongoose.Schema.Types.Mixed, default: null },
        error: { type: mongoose.Schema.Types.Mixed, default: null },
        requestedBy: { type: String, default: null },
        startedAt: { type: Date, required: true },
        finishedAt: { type: Date, default: null },
        consumption: { type: mongoose.Schema.Types.Mixed, default: null }
    },
    {
        versionKey: false,
        minimize: false
    }
);

bomCalculationSchema.index({ startedAt: -1 });
bomCalculationSchema.index({ orderIds: 1 });

module.exports =
    mongoose.models.BomCalculation ||
    mongoose.model('BomCalculation', bomCalculationSchema);
