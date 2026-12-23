'use strict';

const UNFINISHED = ['PENDING', 'IN_PROGRESS'];

// BCK15: pending and in-progress pizzas that no Active plan allocates, in
// acceptance order. The Manager regenerates a plan for them (AI07) and checks
// its impact before activating it.
class GetMissingWorkService {
    constructor({ pizzaWorkItemRepository, planAllocationRepository }) {
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.planAllocationRepository = planAllocationRepository;
    }

    async execute() {
        const unfinished = await this.pizzaWorkItemRepository.search({ statuses: UNFINISHED });
        const allocated = new Set(
            await this.planAllocationRepository.findAllocatedWorkItemIds(unfinished.map((workItem) => workItem.id))
        );

        return unfinished
            .filter((workItem) => !allocated.has(workItem.id))
            .map((workItem) => ({
                workItemId: workItem.id,
                orderId: workItem.orderId,
                orderNumber: workItem.orderNumber,
                serviceGroupId: workItem.serviceGroupId,
                markerCode: workItem.markerCode,
                status: workItem.status,
                confirmedAt: workItem.confirmedAt,
                startedAt: workItem.startedAt,
                acceptanceSequence: workItem.acceptanceSequence
            }));
    }
}

module.exports = GetMissingWorkService;
