'use strict';

class RecordSharedResourceDownloadService {
    constructor(sharedResourceAuditRepository) {
        this.sharedResourceAuditRepository =
            sharedResourceAuditRepository;
    }

    async execute({
        actorId,
        resourceId,
        fileName,
        outcome
    }) {
        await this.sharedResourceAuditRepository.create({
            actorId,
            action: 'download',
            resourceId,
            fileName,
            outcome,
            details: outcome === 'failure'
                ? 'Failed to download shared resource.'
                : null
        });
    }
}

module.exports = RecordSharedResourceDownloadService;
