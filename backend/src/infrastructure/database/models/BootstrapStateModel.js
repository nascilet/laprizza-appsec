
'use strict';

const mongoose = require('mongoose');

const bootstrapStateSchema = new mongoose.Schema(
    {
        _id: {
            type: String,
            required: true
        },
        completedAt: {
            type: Date,
            required: true
        }
    },
    {
        collection: 'bootstrap_states',
        versionKey: false
    }
);

module.exports =
    mongoose.models.BootstrapState ||
    mongoose.model(
        'BootstrapState',
        bootstrapStateSchema
    );
