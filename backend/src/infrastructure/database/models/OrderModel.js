const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        orderNumber: { type: String, required: true },
        serviceGroupId: { type: String, required: true },
        client: {
            kind: { type: String, required: true, enum: ['ACCOUNT', 'GUEST'] },
            customerNumber: { type: String, default: null },
            userId: { type: String, default: null },
            accessTokenHash: { type: String, default: null }
        },
        fulfilment: {
            type: { type: String, required: true, enum: ['TABLE', 'NON_TABLE'] },
            markerCode: { type: String, default: null }
        },
        items: { type: [mongoose.Schema.Types.Mixed], required: true },
        pizzaCount: { type: Number, required: true },
        totalPrice: { type: Number, required: true },
        allergenCodes: { type: [String], default: [] },
        status: {
            type: String,
            required: true,
            enum: ['CONFIRMED', 'IN_PREPARATION', 'READY']
        },
        confirmedAt: { type: Date, required: true },
        readyAt: { type: Date, default: null },
        submission: {
            scope: { type: String, required: true },
            key: { type: String, required: true },
            fingerprint: { type: String, required: true }
        },
        version: { type: Number, required: true, default: 0 }
    },
    {
        versionKey: false,
        minimize: false
    }
);

orderSchema.index({ orderNumber: 1 }, { unique: true, name: 'unique_order_number' });

orderSchema.index(
    { 'submission.scope': 1, 'submission.key': 1 },
    { unique: true, name: 'unique_submission' }
);

orderSchema.index({ 'client.customerNumber': 1, confirmedAt: -1 });
orderSchema.index({ status: 1, confirmedAt: 1 });
orderSchema.index({ 'fulfilment.markerCode': 1, confirmedAt: -1 });

module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);
