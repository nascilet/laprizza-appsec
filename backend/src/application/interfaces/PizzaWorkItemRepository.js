class PizzaWorkItemRepository {
    async insertMany(workItems, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Throws ConflictError STALE_VERSION when the work item changed since it was read.
    async save(workItem, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findById(id, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findByOrderId(orderId, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Ordered by acceptance sequence.
    async search({ statuses = null, afterSequence = null, limit = null } = {}) {
        throw new Error('Not implemented.');
    }

    // The pizzas with these identifiers that exist; unknown ones are omitted.
    async findByIds(ids, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Every pizza, whatever its status, of the orders that still have a
    // pending or in-progress pizza. Ordered by acceptance sequence.
    async searchOpenGroups() {
        throw new Error('Not implemented.');
    }
}

module.exports = PizzaWorkItemRepository;
