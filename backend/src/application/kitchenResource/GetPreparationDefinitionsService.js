'use strict';

const ServiceUnavailableError = require('../errors/ServiceUnavailableError');

// What the planning service needs to calculate durations and assign
// resources (AI07, AI08): the active kitchen revision with its resources and
// availability, and the active timing rules, read together.
class GetPreparationDefinitionsService {
    constructor({ getKitchenResourcesService, preparationTimingRulesRepository }) {
        this.getKitchenResourcesService = getKitchenResourcesService;
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
    }

    async execute({ from = new Date(), to = null } = {}) {
        const [kitchen, timingRules] = await Promise.all([
            this.getKitchenResourcesService.execute({ from, to, requirePlanningResources: true }),
            this.preparationTimingRulesRepository.findActive()
        ]);

        if (!timingRules) {
            throw new ServiceUnavailableError('Não existem regras de tempo de preparação ativas.');
        }

        return { ...kitchen, timingRules };
    }
}

module.exports = GetPreparationDefinitionsService;
