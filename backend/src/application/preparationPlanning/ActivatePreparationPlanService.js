'use strict';

const { activePlanningVersions, requirePlan, requireVersion, conflictFrom } = require('./preparationPlanSupport');

// BCK14 (ADR-0034): a Manager activates a saved plan. In one transaction the
// plan is checked against the current kitchen revision, timing rules and
// pizza states, the Active plans it replaces are superseded, their
// allocations are replaced by its own, and the activation is recorded with
// its author, time and replaced plans. The unique allocation index keeps one
// Active allocation per pizza when two activations run at the same time.
// Orders, pizza work items, executions and stock are only read.
//
// BCK15 (ADR-0035): superseding Active plans needs explicit confirmation: the
// request lists the plans it expects to supersede (from the impact preview)
// and a reason. The amendment, with the old/new values of every changed
// pizza, is stored with the plan in the same transaction.
class ActivatePreparationPlanService {
    constructor({
        preparationPlanRepository,
        planAllocationRepository,
        pizzaWorkItemRepository,
        kitchenConfigurationRepository,
        preparationTimingRulesRepository,
        transactionManager
    }) {
        this.preparationPlanRepository = preparationPlanRepository;
        this.planAllocationRepository = planAllocationRepository;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
        this.transactionManager = transactionManager;
    }

    async execute({ planId, version, actor, supersedes = undefined, reason = null, now = new Date() }) {
        const activeVersions = await activePlanningVersions(this);

        const activated = await this.transactionManager.runInTransaction(async (transaction) => {
            const plan = requirePlan(await this.preparationPlanRepository.findById(planId, transaction));

            requireVersion(plan, version);

            const ownWorkItems = await this.pizzaWorkItemRepository.findByIds(plan.workItemIds(), transaction);
            const activationRefusal = plan.activationRefusal({ activeVersions, workItems: ownWorkItems });

            if (activationRefusal) {
                throw conflictFrom(activationRefusal);
            }

            const replaced = await this.preparationPlanRepository.findActiveCovering(plan.workItemIds(), transaction);
            const replacedWorkItems = await this.pizzaWorkItemRepository.findByIds(
                replaced.flatMap((activePlan) => activePlan.workItemIds()),
                transaction
            );
            const replacementRefusal = plan.replacementRefusal({ activePlans: replaced, workItems: replacedWorkItems });

            if (replacementRefusal) {
                throw conflictFrom(replacementRefusal);
            }

            const replacedPlanIds = replaced.map((activePlan) => activePlan.id);
            const confirmationRefusal = plan.confirmationRefusal({ replacedPlanIds, supersedes });

            if (confirmationRefusal) {
                throw conflictFrom(confirmationRefusal);
            }

            // Validates the reason before anything is written.
            plan.activate({ actor, now, replacedPlanIds, reason, changes: plan.changesFrom(replaced) });

            for (const activePlan of replaced) {
                activePlan.supersede({ byPlanId: plan.id, now });
                await this.preparationPlanRepository.update(activePlan, transaction);
                await this.planAllocationRepository.deleteByPlanId(activePlan.id, transaction);
            }

            await this.planAllocationRepository.insertMany(plan.allocations(), transaction);

            return this.preparationPlanRepository.update(plan, transaction);
        });

        return activated.toJSON();
    }
}

module.exports = ActivatePreparationPlanService;
