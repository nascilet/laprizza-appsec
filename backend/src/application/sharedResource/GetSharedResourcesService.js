'use strict';

class GetSharedResourcesService {
    constructor(
        sharedResourceRepository,
        sharedResourceAuditRepository
    ) {
        this.sharedResourceRepository =
            sharedResourceRepository;

        this.sharedResourceAuditRepository =
            sharedResourceAuditRepository;
    }

    async execute(actorId) {
        try {
            const resources =
                await this.sharedResourceRepository.findAll();

            await this.sharedResourceAuditRepository.create({
                actorId,
                action: 'list',
                outcome: 'success'
            });

            return resources;
        } catch (error) {
            try {
                await this.sharedResourceAuditRepository.create({
                    actorId,
                    action: 'list',
                    outcome: 'failure',
                    details: 'Failed to list shared resources.'
                });
            } catch (auditError) {
                // Keep the original error.
            }

            throw error;
        }
    }
}

module.exports = GetSharedResourcesService;
