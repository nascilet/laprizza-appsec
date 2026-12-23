'use strict';

const mongoose = require('mongoose');

const loginAttemptSchema = new mongoose.Schema(
    {
        identifier: {
            type: String,
            required: true,
            unique: true
        },
        failedCount: {
            type: Number,
            required: true,
            default: 0,
            min: 0
        },
        lastFailedAt: {
            type: Date,
            default: null
        },
        lockedUntil: {
            type: Date,
            default: null
        },
        expiresAt: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);


loginAttemptSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 }
);

module.exports = mongoose.model(
    'LoginAttempt',
    loginAttemptSchema
);
