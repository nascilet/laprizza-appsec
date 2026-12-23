const mongoose = require('mongoose');

// BCK14 (ADR-0034): _id is the plan id, e.g. "PLN-<uuid>"; result is the
// schedule result in the planning contract format, stored unchanged.
const preparationPlanSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        status: { type: String, required: true, enum: ['PROPOSED', 'SAVED', 'ACTIVE', 'SUPERSEDED'] },
        snapshotId: { type: String, required: true },
        simulation: { type: Boolean, required: true, default: false },
        workItemIds: { type: [String], default: [] },
        result: { type: mongoose.Schema.Types.Mixed, required: true },
        proposedAt: { type: Date, required: true },
        expiresAt: { type: Date, required: true },
        savedBy: { type: String, default: null },
        savedAt: { type: Date, default: null },
        activatedBy: { type: String, default: null },
        activatedAt: { type: Date, default: null },
        supersedes: { type: [String], default: [] },
        supersededBy: { type: String, default: null },
        supersededAt: { type: Date, default: null },
        // BCK15 (ADR-0035): the Active plan a revision was calculated from, and
        // the audit record of an activation that superseded plans.
        revisionOf: { type: String, default: null },
        amendment: { type: mongoose.Schema.Types.Mixed, default: null },
        version: { type: Number, required: true, default: 0 }
    },
    {
        versionKey: false,
        minimize: false
    }
);

// Proposals that were never saved are removed after they expire; saved,
// active and superseded plans are kept for history.
preparationPlanSchema.index(
    { expiresAt: 1 },
    {
        expireAfterSeconds: 0,
        partialFilterExpression: { status: 'PROPOSED' },
        name: 'expire_unsaved_proposals'
    }
);

preparationPlanSchema.index({ status: 1, workItemIds: 1 });
preparationPlanSchema.index({ proposedAt: -1 });

module.exports =
    mongoose.models.PreparationPlan ||
    mongoose.model('PreparationPlan', preparationPlanSchema);
