const mongoose = require('mongoose');

const resourceAvailabilityChangeSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        kitchenConfigurationCode: { type: String, required: true },
        resourceId: { type: String, required: true },
        from: { type: Date, required: true },
        to: { type: Date, default: null },
        unavailableSlots: { type: Number, default: null },
        reason: { type: String, required: true },
        createdBy: { type: String, default: null },
        createdAt: { type: Date, required: true },
        revokedAt: { type: Date, default: null },
        revokedBy: { type: String, default: null },
        revocationReason: { type: String, default: null }
    },
    {
        versionKey: false,
        minimize: false
    }
);

resourceAvailabilityChangeSchema.index({ kitchenConfigurationCode: 1, from: 1 });
resourceAvailabilityChangeSchema.index({ resourceId: 1, from: 1 });

module.exports =
    mongoose.models.ResourceAvailabilityChange ||
    mongoose.model('ResourceAvailabilityChange', resourceAvailabilityChangeSchema);
