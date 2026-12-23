class PlanningService {
    async calculateBom(request) {
        throw new Error('Not implemented.');
    }

    async calculateRequirements(request) {
        throw new Error('Not implemented.');
    }

    // AI07: schedules a planning input snapshot (contract v1, ADR-0025) and
    // returns a result that satisfies the contract.
    async schedule(request) {
        throw new Error('Not implemented.');
    }
}

module.exports = PlanningService;
