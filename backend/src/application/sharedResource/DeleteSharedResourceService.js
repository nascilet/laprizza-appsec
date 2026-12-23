'use strict';

const NotFoundError = require(
    '../errors/NotFoundError'
);

const ValidationError = require(
    '../errors/ValidationError'
);

class DeleteSharedResourceService {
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
        let deletedResource = null;

        try {
            if (!actorId) {
                throw new ValidationError(
                    'The deleting user is required.'
                );
            }

            resource =
                await this.sharedResourceRepository.findById(
                    resourceId
                );

            if (!resource) {
                throw new NotFoundError(
                    'Shared resource not found.'
                );
            }

            deletedResource =
                await this.sharedResourceRepository.delete(
                    resourceId
                );

            if (!deletedResource) {
                throw new NotFoundError(
                    'Shared resource not found.'
                );
            }

            await this.sharedResourceFileRepository.delete(
                resource.storedName,
                resource.category
            );

            await this.sharedResourceAuditRepository.create({
                actorId,
                action: 'delete',
                resourceId: deletedResource.resourceId,
                fileName: deletedResource.originalName,
                outcome: 'success'
            });

            return deletedResource;
        } catch (error) {
            try {
                await this.sharedResourceAuditRepository.create({
                    actorId,
                    action: 'delete',
                    resourceId,
                    fileName: resource?.originalName ?? null,
                    outcome: 'failure',
                    details: error.code === 'NOT_FOUND'
                        ? 'Shared resource not found.'
                        : 'Failed to delete shared resource.'
                });
            } catch (auditError) {
                // Keep the original error.
            }

            throw error;
        }
    }
}

module.exports = DeleteSharedResourceService;
