const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema(
    {
        activity: { type: String, required: true, enum: ['ASSEMBLY', 'COOKING'] },
        status: { type: String, required: true, enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED'] },
        resourceId: { type: String, default: null },
        ovenSlot: { type: Number, default: null },
        startedAt: { type: Date, default: null },
        endedAt: { type: Date, default: null },
        startedBy: { type: String, default: null },
        completedBy: { type: String, default: null },
        departureReason: { type: String, default: null },
        planned: { type: mongoose.Schema.Types.Mixed, default: null }
    },
    { _id: false }
);

const eventSchema = new mongoose.Schema(
    {
        operationId: { type: String, required: true },
        executionId: { type: String, required: true },
        activity: { type: String, required: true, enum: ['ASSEMBLY', 'COOKING'] },
        type: { type: String, required: true, enum: ['START', 'COMPLETE'] },
        occurredAt: { type: Date, required: true },
        recordedAt: { type: Date, required: true },
        actor: { type: String, required: true },
        source: { type: String, required: true, enum: ['STAFF', 'VIEWER'] },
        resourceId: { type: String, default: null },
        ovenSlot: { type: Number, default: null },
        requestKey: { type: String, required: true }
    },
    { _id: false }
);

const preparationExecutionSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        workItemId: { type: String, required: true },
        orderId: { type: String, required: true },
        orderNumber: { type: String, required: true },
        plan: {
            planId: { type: String, required: true },
            version: { type: Number, required: true },
            kitchenConfiguration: {
                code: { type: String, required: true },
                revision: { type: Number, required: true }
            }
        },
        status: { type: String, required: true, enum: ['IN_PROGRESS'] },
        startedAt: { type: Date, required: true },
        startedBy: { type: String, required: true },
        planned: {
            assemblyResourceId: { type: String, default: null },
            ovenResourceId: { type: String, default: null },
            ovenSlot: { type: Number, default: null },
            startsAt: { type: Date, default: null }
        },
        actual: {
            assemblyResourceId: { type: String, required: true },
            ovenResourceId: { type: String, required: true },
            ovenSlot: { type: Number, required: true }
        },
        departures: { type: [mongoose.Schema.Types.Mixed], default: [] },
        departureReason: { type: String, default: null },
        activities: {
            ASSEMBLY: { type: activitySchema, default: null },
            COOKING: { type: activitySchema, default: null }
        },
        events: { type: [eventSchema], default: [] },
        version: { type: Number, required: true, default: 0 }
    },
    {
        versionKey: false,
        minimize: false
    }
);

preparationExecutionSchema.index(
    { workItemId: 1 },
    { unique: true, name: 'one_execution_per_pizza' }
);

preparationExecutionSchema.index({ 'plan.planId': 1 });

// BCK17: an assembly employee or an oven slot in use by another pizza.
preparationExecutionSchema.index({ 'activities.ASSEMBLY.status': 1, 'activities.ASSEMBLY.resourceId': 1 });
preparationExecutionSchema.index({ 'activities.COOKING.status': 1, 'activities.COOKING.resourceId': 1, 'activities.COOKING.ovenSlot': 1 });

module.exports =
    mongoose.models.PreparationExecution ||
    mongoose.model('PreparationExecution', preparationExecutionSchema);