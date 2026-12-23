
'use strict';

const mongoose = require('mongoose');

const schema = new mongoose.Schema(
    {
        userId: {
            type: String,
            ref: 'User',
            required: true,
            index: true
        },

        issuer: {
            type: String,
            required: true
        },

        subject: {
            type: String,
            required: true
        },

        provider: {
            type: String,
            required: true,
            enum: ['google']
        }
    },
    {
        timestamps: true
    }
);

schema.index(
    { issuer: 1, subject: 1 },
    { unique: true }
);

schema.index(
    { userId: 1, provider: 1 },
    { unique: true }
);

module.exports = mongoose.model(
    'ExternalIdentity',
    schema
);
