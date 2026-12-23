'use strict';

const mongoose = require('mongoose');

// AA05: nunca guarda passwords, cookies, tokens, corpo ou query string.
// AA09 (ADR-0037): também autenticações, alterações e acessos de serviço, com
// ator, alvo, resultado e identificador de correlação; nunca o email.
const RETENTION_SECONDS = 90 * 24 * 60 * 60;

const securityEventSchema = new mongoose.Schema(
    {
        type: {
            type: String,
            required: true,
            enum: [
                'authentication_required',
                'access_denied',
                'csrf_rejected',
                'authentication',
                'change',
                'service_access'
            ],
            index: true
        },
        status: {
            type: Number,
            required: true
        },
        method: {
            type: String,
            required: true
        },
        path: {
            type: String,
            required: true
        },
        ip: {
            type: String,
            default: null
        },
        userAgent: {
            type: String,
            default: null
        },
        userId: {
            type: String,
            default: null,
            index: true
        },
        roles: {
            type: [String],
            default: []
        },
        requiredRoles: {
            type: [String],
            default: []
        },
        // AA08: permission of the operational matrix that was required.
        requiredPermission: {
            type: String,
            default: null
        },
        reason: {
            type: String,
            required: true
        },
        // AA09
        outcome: {
            type: String,
            enum: ['SUCCESS', 'FAILURE', 'DENIED'],
            default: 'DENIED',
            index: true
        },
        action: {
            type: String,
            default: null,
            index: true
        },
        actorKind: {
            type: String,
            enum: ['USER', 'SERVICE', 'ANONYMOUS'],
            default: 'ANONYMOUS'
        },
        targetType: {
            type: String,
            default: null
        },
        targetId: {
            type: String,
            default: null,
            index: true
        },
        correlationId: {
            type: String,
            default: null,
            index: true
        },
        code: {
            type: String,
            default: null
        },
        details: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        },
        timeZone: {
            type: String,
            default: 'UTC'
        }
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
        versionKey: false
    }
);

securityEventSchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: RETENTION_SECONDS }
);

module.exports = mongoose.model(
    'SecurityEvent',
    securityEventSchema
);
