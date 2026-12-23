
'use strict';

const mongoose = require('mongoose');

const revokedTokenSchema = new mongoose.Schema(
    {
        jti: {
            type: String,
            required: true,
            unique: true,
            index: true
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

// A eliminação TTL pode atrasar, mas a revogação é verificada pela existência
// do registo, não pela expiração.
revokedTokenSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 }
);

module.exports = mongoose.model(
    'RevokedToken',
    revokedTokenSchema
);
