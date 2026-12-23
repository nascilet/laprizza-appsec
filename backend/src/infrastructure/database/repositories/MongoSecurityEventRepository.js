const mongoose = require('mongoose');

const SecurityEventRepository = require('../../../application/interfaces/SecurityEventRepository');
const SecurityEventModel = require('../models/SecurityEventModel');

const CONNECTED = 1;
const EXACT_FILTERS = ['type', 'action', 'outcome', 'userId', 'targetType', 'targetId', 'correlationId'];

function toRecord(document) {
    return {
        id: String(document._id),
        createdAt: document.createdAt.toISOString(),
        timeZone: document.timeZone ?? 'UTC',
        type: document.type,
        outcome: document.outcome ?? 'DENIED',
        action: document.action ?? null,
        actorKind: document.actorKind ?? (document.userId ? 'USER' : 'ANONYMOUS'),
        userId: document.userId ?? null,
        roles: document.roles ?? [],
        targetType: document.targetType ?? null,
        targetId: document.targetId ?? null,
        correlationId: document.correlationId ?? null,
        code: document.code ?? null,
        reason: document.reason,
        status: document.status,
        method: document.method,
        path: document.path,
        ip: document.ip ?? null,
        userAgent: document.userAgent ?? null,
        requiredRoles: document.requiredRoles ?? [],
        requiredPermission: document.requiredPermission ?? null,
        details: document.details ?? null
    };
}

class MongoSecurityEventRepository extends SecurityEventRepository {
    async record(event) {
        // Without a connection Mongoose would keep the write pending;
        // the event is only reported on the console.
        if (mongoose.connection.readyState !== CONNECTED) {
            console.warn(
                'Evento de segurança não persistido:',
                event.type, event.status, event.method, event.path
            );
            return;
        }

        await SecurityEventModel.create(event);
    }

    // AA09: investigation queries of the Administrator.
    async find({ from = null, to = null, limit = 100, ...filter } = {}) {
        const query = {};

        for (const key of EXACT_FILTERS) {
            if (filter[key] !== undefined && filter[key] !== null) {
                query[key] = String(filter[key]);
            }
        }

        if (from || to) {
            query.createdAt = {
                ...(from ? { $gte: from } : {}),
                ...(to ? { $lte: to } : {})
            };
        }

        const documents = await SecurityEventModel.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .limit(limit)
            .lean();

        return documents.map(toRecord);
    }
}

module.exports = MongoSecurityEventRepository;
