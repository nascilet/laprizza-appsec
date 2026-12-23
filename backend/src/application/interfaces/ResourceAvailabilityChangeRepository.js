class ResourceAvailabilityChangeRepository {
    async create(change, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Stores the revocation of an existing change.
    async save(change, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    // Changes of a configuration that overlap [from, to) (`to` null: open
    // ended), ordered by start. Revoked changes only with `includeRevoked`.
    async search({ kitchenConfigurationCode, from = null, to = null, includeRevoked = false } = {}) {
        throw new Error('Not implemented.');
    }
}

module.exports = ResourceAvailabilityChangeRepository;
