'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');

// The resources of the active kitchen and their availability changes that
// overlap [from, to). By default, every change still in force from now on.
class GetKitchenResourcesService {
    constructor({ kitchenConfigurationRepository, resourceAvailabilityChangeRepository }) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.resourceAvailabilityChangeRepository = resourceAvailabilityChangeRepository;
    }

    async execute({ from = new Date(), to = null, includeRevoked = false, requirePlanningResources = false } = {}) {
        const kitchen = await this.kitchenConfigurationRepository.findActive();

        if (!kitchen) {
            throw new NotFoundError('Não existe nenhuma configuração de cozinha ativa.');
        }

        if (requirePlanningResources && !kitchen.hasPlanningResources()) {
            throw new ConflictError(
                'A cozinha ativa precisa de pelo menos um empregado de montagem e um forno.',
                'KITCHEN_RESOURCE_MISSING'
            );
        }

        const availability = await this.resourceAvailabilityChangeRepository.search({
            kitchenConfigurationCode: kitchen.code,
            from,
            to,
            includeRevoked
        });

        // Changes of resources removed from the current revision no longer apply.
        return {
            kitchenConfiguration: { code: kitchen.code, name: kitchen.name, revision: kitchen.revision },
            resources: kitchen.operationalResources.map(resource => ({ ...resource })),
            availability: availability.filter(change => kitchen.findResource(change.resourceId) !== null)
        };
    }
}

module.exports = GetKitchenResourcesService;
