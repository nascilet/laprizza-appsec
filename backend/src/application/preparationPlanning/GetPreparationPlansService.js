'use strict';

const { requirePlan } = require('./preparationPlanSupport');

// BCK14: plans for the Manager (history) and the Active plans for the
// kitchen, execution (BCK16) and playback, which must load the kitchen
// revision each plan was calculated with (AC5).
class GetPreparationPlansService {
    constructor({ preparationPlanRepository }) {
        this.preparationPlanRepository = preparationPlanRepository;
    }

    async list({ status = null, from = null, to = null, limit = 50 } = {}) {
        const plans = await this.preparationPlanRepository.search({ status, from, to, limit });

        return plans.map((plan) => plan.toSummary());
    }

    async get(planId) {
        return requirePlan(await this.preparationPlanRepository.findById(planId)).toJSON();
    }

    async getActive() {
        const plans = await this.preparationPlanRepository.findActive();

        return plans.map((plan) => plan.toJSON());
    }
}

module.exports = GetPreparationPlansService;
