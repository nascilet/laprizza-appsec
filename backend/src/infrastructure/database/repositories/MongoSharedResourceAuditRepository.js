
'use strict';

const SharedResourceAuditRepository = require(
    '../../../application/interfaces/SharedResourceAuditRepository'
);

const SharedResourceAuditModel = require(
    '../models/SharedResourceAuditModel'
);

class MongoSharedResourceAuditRepository extends SharedResourceAuditRepository {

    async create(event) {
        const document = await SharedResourceAuditModel.create({
            actorId: event.actorId,
            action: event.action,
            resourceId: event.resourceId ?? null,
            fileName: event.fileName ?? null,
            outcome: event.outcome,
            details: event.details ?? null
        });

        return {
            id: String(document._id),
            actorId: document.actorId,
            action: document.action,
            resourceId: document.resourceId,
            fileName: document.fileName,
            outcome: document.outcome,
            details: document.details,
            createdAt: document.createdAt
        };
    }
}

module.exports = MongoSharedResourceAuditRepository;
