const mongoose = require('mongoose');

const pizzaWorkItemSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        orderId: { type: String, required: true },
        orderNumber: { type: String, required: true },
        lineNo: { type: Number, required: true },
        unitIndex: { type: Number, required: true },
        serviceGroupId: { type: String, required: true },
        markerCode: { type: String, default: null },
        pizza: { type: mongoose.Schema.Types.Mixed, required: true },
        confirmedAt: { type: Date, required: true },
        acceptanceSequence: { type: Number, required: true },
        status: {
            type: String,
            required: true,
            enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED']
        },
        startedAt: { type: Date, default: null },
        completedAt: { type: Date, default: null },
        version: { type: Number, required: true, default: 0 }
    },
    {
        versionKey: false,
        minimize: false
    }
);

pizzaWorkItemSchema.index(
    { acceptanceSequence: 1 },
    { unique: true, name: 'unique_acceptance_sequence' }
);
pizzaWorkItemSchema.index({ status: 1, acceptanceSequence: 1 });
pizzaWorkItemSchema.index({ orderId: 1, lineNo: 1, unitIndex: 1 });

module.exports =
    mongoose.models.PizzaWorkItem ||
    mongoose.model('PizzaWorkItem', pizzaWorkItemSchema);
