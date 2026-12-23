'use strict';

const { activePlanningVersions, requirePlan } = require('./preparationPlanSupport');

// BCK15 (ADR-0035): what activating a plan would do now, before the Manager
// confirms it: the Active plans it would supersede, the old and new
// allocation of every changed pizza, and the problems that would block it.
// Nothing is changed.
class GetPlanImpactService {
    constructor({
        preparationPlanRepository,
        pizzaWorkItemRepository,
        kitchenConfigurationRepository,
        preparationTimingRulesRepository
    }) {
        this.preparationPlanRepository = preparationPlanRepository;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
    }

    async execute(planId) {
        const plan = requirePlan(await this.preparationPlanRepository.findById(planId));
        const activeVersions = await activePlanningVersions(this);
        const replaced = (await this.preparationPlanRepository.findActiveCovering(plan.workItemIds()))
            .filter((activePlan) => activePlan.id !== plan.id);
        const workItems = await this.pizzaWorkItemRepository.findByIds([
            ...new Set([...plan.workItemIds(), ...replaced.flatMap((activePlan) => activePlan.workItemIds())])
        ]);

        const blockers = [
            plan.activationRefusal({ activeVersions, workItems }),
            plan.replacementRefusal({ activePlans: replaced, workItems })
        ].filter(Boolean);

        return {
            planId: plan.id,
            status: plan.status,
            version: plan.version,
            revisionOf: plan.revisionOf,
            supersedes: replaced.map((activePlan) => ({
                planId: activePlan.id,
                activatedBy: activePlan.activatedBy,
                activatedAt: activePlan.activatedAt,
                workItemIds: activePlan.workItemIds()
            })),
            changes: plan.changesFrom(replaced),
            blockers
        };
    }
}

module.exports = GetPlanImpactService;
