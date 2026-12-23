// BCK14 (ADR-0034): the allocations of the Active plans. The store enforces
// at most one allocation per pizza work item and reports a second one as a
// ConflictError with code ALLOCATION_CONFLICT.
class PlanAllocationRepository {
    async insertMany(allocations, transaction = null) {
        throw new Error('Not implemented.');
    }

    async deleteByPlanId(planId, transaction = null) {
        throw new Error('Not implemented.');
    }

    // BCK15: which of these pizza work items have an Active allocation.
    async findAllocatedWorkItemIds(workItemIds) {
        throw new Error('Not implemented.');
    }
}

module.exports = PlanAllocationRepository;
