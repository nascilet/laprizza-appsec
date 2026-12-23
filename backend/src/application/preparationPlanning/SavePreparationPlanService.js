'use strict';

const { activePlanningVersions, requirePlan, requireVersion, conflictFrom } = require('./preparationPlanSupport');

// BCK14 (ADR-0034): a Manager saves a proposed plan as an immutable plan
// version. Saving allocates no work, records no execution and changes no stock.
class SavePreparationPlanService {
    constructor({ preparationPlanRepository, kitchenConfigurationRepository, preparationTimingRulesRepository }) {
        this.preparationPlanRepository = preparationPlanRepository;
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
    }

    async execute({ planId, version, actor, now = new Date() }) {
        const plan = requirePlan(await this.preparationPlanRepository.findById(planId));

        requireVersion(plan, version);

        const activeVersions = await activePlanningVersions(this);
        const refusal = plan.saveRefusal({ now, activeVersions });

        if (refusal) {
            throw conflictFrom(refusal);
        }

        plan.save({ actor, now, activeVersions });

        return (await this.preparationPlanRepository.update(plan)).toJSON();
    }
}

module.exports = SavePreparationPlanService;
