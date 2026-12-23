const mongoose = require('mongoose');

// BCK14 (ADR-0034): one document per pizza allocated by an Active plan.
const planAllocationSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        workItemId: { type: String, required: true },
        planId: { type: String, required: true },
        assemblyResourceId: { type: String, default: null },
        ovenResourceId: { type: String, default: null },
        ovenSlot: { type: Number, default: null },
        startOffsetS: { type: Number, required: true },
        endOffsetS: { type: Number, required: true }
    },
    {
        versionKey: false,
        minimize: false
    }
);

// At most one Active allocation per pizza, also under simultaneous activations.
planAllocationSchema.index(
    { workItemId: 1 },
    { unique: true, name: 'one_active_allocation_per_pizza' }
);

planAllocationSchema.index({ planId: 1 });

module.exports =
    mongoose.models.PlanAllocation ||
    mongoose.model('PlanAllocation', planAllocationSchema);
