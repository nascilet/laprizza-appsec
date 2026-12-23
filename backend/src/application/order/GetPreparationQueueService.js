'use strict';

const PizzaWorkItem = require('../../domain/order/PizzaWorkItem');

const DEFAULT_LIMIT = 500;

// Read-only: polling never enqueues a pizza. `afterSequence` lets a client
// resume from the last item it received. `openGroups` returns the complete
// groups planning needs (BCK14, AI07): every pizza of the orders not yet ready.
class GetPreparationQueueService {
    constructor({ pizzaWorkItemRepository }) {
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
    }

    async execute({
        statuses = [PizzaWorkItem.STATUSES.PENDING],
        afterSequence = null,
        limit = DEFAULT_LIMIT,
        openGroups = false
    } = {}) {
        const items = openGroups
            ? await this.pizzaWorkItemRepository.searchOpenGroups()
            : await this.pizzaWorkItemRepository.search({ statuses, afterSequence, limit });

        return {
            items,
            lastSequence: items.length > 0 ? items[items.length - 1].acceptanceSequence : afterSequence
        };
    }
}

module.exports = GetPreparationQueueService;
