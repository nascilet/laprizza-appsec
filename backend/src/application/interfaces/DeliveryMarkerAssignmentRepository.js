class DeliveryMarkerAssignmentRepository {
    // Throws ConflictError MARKER_IN_USE when the marker already has an ACTIVE assignment.
    async create(assignment, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Throws ConflictError STALE_VERSION.
    async save(assignment, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findActiveByMarkerCode(markerCode, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findActiveByOrderId(orderId, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Most recent first.
    async findByMarkerCode(markerCode) {
        throw new Error('Not implemented.');
    }
}

module.exports = DeliveryMarkerAssignmentRepository;
