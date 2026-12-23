class OrderRepository {
    // Throws ConflictError DUPLICATE_SUBMISSION for a repeated scope and key.
    async insert(order, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Throws ConflictError STALE_VERSION when the order changed since it was read.
    async save(order, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findById(id, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findByOrderNumber(orderNumber, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findBySubmission(scope, key, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Most recent first. Every filter is optional.
    async search({ customerNumber, statuses, markerCode, from, to, limit } = {}) {
        throw new Error('Not implemented.');
    }
}

module.exports = OrderRepository;
