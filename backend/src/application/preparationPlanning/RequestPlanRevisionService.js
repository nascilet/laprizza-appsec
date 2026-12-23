'use strict';

const ConflictError = require('../errors/ConflictError');
const { requirePlan } = require('./preparationPlanSupport');

// BCK15 (ADR-0035): revises an Active plan. The stored result of that plan is
// the AI08 baseline, so the revision is always compared with the plan that is
// really Active, never with a copy sent by a client. Resource availability and
// timing rules are changed beforehand through BCK13; the planning service
// recalculates the unstarted work only and keeps recorded activities fixed.
class RequestPlanRevisionService {
    constructor({ preparationPlanRepository, requestPreparationScheduleService }) {
        this.preparationPlanRepository = preparationPlanRepository;
        this.requestPreparationScheduleService = requestPreparationScheduleService;
    }

    async execute({ planId, horizonSeconds, algorithm, computationBudget = null }) {
        const plan = requirePlan(await this.preparationPlanRepository.findById(planId));

        if (plan.status !== 'ACTIVE') {
            throw new ConflictError(`Só um plano ativo pode ser revisto; este plano está ${plan.status}.`, 'PLAN_NOT_ACTIVE');
        }

        return this.requestPreparationScheduleService.execute({
            horizonSeconds,
            algorithm,
            computationBudget,
            baseline: plan.result,
            revisionOf: plan.id
        });
    }
}

module.exports = RequestPlanRevisionService;
