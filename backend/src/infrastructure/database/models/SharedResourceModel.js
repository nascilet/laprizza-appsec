'use strict';

const mongoose = require('mongoose');

const sharedResourceSchema = new mongoose.Schema({
    resourceId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    originalName: {
        type: String,
        required: true,
        trim: true
    },
    storedName: {
        type: String,
        required: true,
        unique: true
    },
    category: {
        type: String,
        required: true,
        enum: [
            'operational-documents',
            'project-reports',
            'manuals'
        ]
    },
    mimeType: {
        type: String,
        required: true
    },
    size: {
        type: Number,
        required: true,
        min: 1
    },
    uploadedBy: {
        type: String,
        required: true
    }
}, {
    timestamps: {
        createdAt: true,
        updatedAt: false
    },
    versionKey: false
});

sharedResourceSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('SharedResource', sharedResourceSchema);
