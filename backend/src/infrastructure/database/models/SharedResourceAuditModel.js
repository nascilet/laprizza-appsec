
'use strict';

const mongoose = require('mongoose');

const sharedResourceAuditSchema = new mongoose.Schema(
    {
        actorId: {
            type: String,
            required: true,
            index: true
        },
        action: {
            type: String,
            required: true,
            enum: [
                'list',
                'download',
                'upload',
                'delete'
            ],
            index: true
        },
        resourceId: {
            type: String,
            default: null
        },
        fileName: {
            type: String,
            default: null
        },
        outcome: {
            type: String,
            required: true,
            enum: ['success', 'failure']
        },
        details: {
            type: String,
            default: null
        }
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
        versionKey: false
    }
);

sharedResourceAuditSchema.index({
    createdAt: -1
});

module.exports = mongoose.model(
    'SharedResourceAudit',
    sharedResourceAuditSchema
);
