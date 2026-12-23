const mongoose = require('mongoose');

const deliveryMarkerAssignmentSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        markerCode: { type: String, required: true },
        orderId: { type: String, required: true },
        orderNumber: { type: String, required: true },
        status: { type: String, required: true, enum: ['ACTIVE', 'RELEASED'] },
        assignedAt: { type: Date, required: true },
        releasedAt: { type: Date, default: null },
        releasedBy: { type: String, default: null },
        releaseReason: { type: String, default: null },
        version: { type: Number, required: true, default: 0 }
    },
    {
        versionKey: false,
        minimize: false
    }
);

// At most one ACTIVE assignment per marker, also under simultaneous submissions.
deliveryMarkerAssignmentSchema.index(
    { markerCode: 1 },
    {
        unique: true,
        partialFilterExpression: { status: 'ACTIVE' },
        name: 'one_active_assignment_per_marker'
    }
);

deliveryMarkerAssignmentSchema.index({ orderId: 1 });
deliveryMarkerAssignmentSchema.index({ markerCode: 1, assignedAt: -1 });

module.exports =
    mongoose.models.DeliveryMarkerAssignment ||
    mongoose.model('DeliveryMarkerAssignment', deliveryMarkerAssignmentSchema);
