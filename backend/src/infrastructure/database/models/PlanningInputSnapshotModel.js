const mongoose = require('mongoose');

// AI07 (ADR-0025): immutable planning inputs. _id is the snapshot id, e.g.
// "PIS-<uuid>"; content is the snapshot in the planning contract format.
const planningInputSnapshotSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        capturedAt: { type: Date, required: true },
        content: { type: mongoose.Schema.Types.Mixed, required: true }
    },
    {
        versionKey: false,
        minimize: false
    }
);

planningInputSnapshotSchema.index({ capturedAt: -1 });

module.exports =
    mongoose.models.PlanningInputSnapshot ||
    mongoose.model('PlanningInputSnapshot', planningInputSnapshotSchema);
