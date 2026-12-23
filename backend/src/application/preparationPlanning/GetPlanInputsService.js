'use strict';

const NotFoundError = require('../errors/NotFoundError');
const { requirePlan } = require('./preparationPlanSupport');

// WEB11 (ADR-0036): the planning input snapshot of a plan, for the Manager.
// The planning service reads the same snapshot with its own token (AI07);
// this read uses the Manager's session, so the SPA never holds that token.
class GetPlanInputsService {
    constructor({ preparationPlanRepository, planningInputSnapshotRepository }) {
        this.preparationPlanRepository = preparationPlanRepository;
        this.planningInputSnapshotRepository = planningInputSnapshotRepository;
    }

    async execute(planId) {
        const plan = requirePlan(await this.preparationPlanRepository.findById(planId));
        const snapshot = await this.planningInputSnapshotRepository.findById(plan.snapshotId);

        if (!snapshot) {
            throw new NotFoundError(`O snapshot de planeamento ${plan.snapshotId} do plano ${plan.id} não existe.`);
        }

        return snapshot.toContract();
    }
}

module.exports = GetPlanInputsService;
