'use strict';

const NotFoundError = require(
    '../errors/NotFoundError'
);

class GetSharedResourceService {
    constructor(
        sharedResourceRepository,
        sharedResourceAuditRepository,
        sharedResourceFileRepository
    ) {
        this.sharedResourceRepository =
            sharedResourceRepository;

        this.sharedResourceAuditRepository =
            sharedResourceAuditRepository;

        this.sharedResourceFileRepository =
            sharedResourceFileRepository;
    }

    async execute(resourceId, actorId) {
        let resource = null;

        try {
            resource =
                await this.sharedResourceRepository.findById(
                    resourceId
                );

            if (!resource) {
                throw new NotFoundError(
                    'Shared resource not found.'
                );
            }

            // Falha já se o ficheiro físico não existir, em vez de durante o download.
            const filePath =
                await this.sharedResourceFileRepository.findByStoredName(
                    resource.storedName,
                    resource.category
                );

            return { ...resource, filePath };
        } catch (error) {
            try {
                await this.sharedResourceAuditRepository.create({
                    actorId,
                    action: 'download',
                    resourceId,
                    fileName: resource?.originalName ?? null,
                    outcome: 'failure',
                    details: error.code === 'NOT_FOUND'
                        ? 'Shared resource or file not found.'
                        : 'Failed to retrieve shared resource.'
                });
            } catch (auditError) {
                // Keep the original error.
            }

            throw error;
        }
    }
}

module.exports = GetSharedResourceService;
