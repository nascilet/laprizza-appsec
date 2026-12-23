// BCK14 (ADR-0034): preparation plans and their lifecycle.
class PreparationPlanRepository {
    async create(plan, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findById(id, transaction = null) {
        throw new Error('Not implemented.');
    }

    // The Active plans that schedule at least one of these pizzas.
    async findActiveCovering(workItemIds, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findActive() {
        throw new Error('Not implemented.');
    }

    // Newest first; { status, from, to, limit }.
    async search(filters = {}) {
        throw new Error('Not implemented.');
    }

    // Saves the lifecycle of a plan read with this version; a newer version
    // is rejected with STALE_VERSION.
    async update(plan, transaction = null) {
        throw new Error('Not implemented.');
    }
}

module.exports = PreparationPlanRepository;
