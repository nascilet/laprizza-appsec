const mongoose = require('mongoose');

// _id is the version, e.g. "TR-001".
const preparationTimingRulesSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        status: { type: String, required: true, enum: ['DRAFT', 'ACTIVE', 'RETIRED'] },
        assembly: { type: mongoose.Schema.Types.Mixed, required: true },
        cooking: { type: mongoose.Schema.Types.Mixed, required: true },
        componentTypeRoles: { type: mongoose.Schema.Types.Mixed, required: true },
        activities: { type: [mongoose.Schema.Types.Mixed], required: true },
        createdBy: { type: String, default: null },
        createdAt: { type: Date, required: true },
        activatedAt: { type: Date, default: null },
        retiredAt: { type: Date, default: null }
    },
    {
        versionKey: false,
        minimize: false
    }
);

preparationTimingRulesSchema.index(
    { status: 1 },
    { unique: true, partialFilterExpression: { status: 'ACTIVE' }, name: 'one_active_timing_rules' }
);

module.exports =
    mongoose.models.PreparationTimingRules ||
    mongoose.model('PreparationTimingRules', preparationTimingRulesSchema);
