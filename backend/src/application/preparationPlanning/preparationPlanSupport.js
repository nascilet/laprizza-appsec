'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');

// BCK14: helpers shared by the preparation plan services.

// The kitchen configuration revision and timing-rules version in force now.
async function activePlanningVersions({ kitchenConfigurationRepository, preparationTimingRulesRepository }) {
    const [kitchen, timingRules] = await Promise.all([
        kitchenConfigurationRepository.findActive(),
        preparationTimingRulesRepository.findActive()
    ]);

    return {
        kitchenConfiguration: kitchen ? { code: kitchen.code, revision: kitchen.revision } : null,
        timingRulesVersion: timingRules ? timingRules.version : null
    };
}

function requirePlan(plan) {
    if (!plan) {
        throw new NotFoundError('O plano de preparação não existe.');
    }

    return plan;
}

// The client must act on the version it read (ADR-0026).
function requireVersion(plan, version) {
    if (plan.version !== version) {
        throw new ConflictError('O plano foi alterado entretanto. Volte a carregá-lo.', 'STALE_VERSION');
    }
}

function conflictFrom(refusal) {
    const error = new ConflictError(refusal.message, refusal.code);

    if (refusal.workItemIds) {
        error.details = refusal.workItemIds.map((workItemId) => ({ workItemId }));
    }

    return error;
}

module.exports = { activePlanningVersions, requirePlan, requireVersion, conflictFrom };
