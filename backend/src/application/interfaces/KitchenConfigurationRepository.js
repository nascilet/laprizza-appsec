class KitchenConfigurationRepository {

    async create(configuration) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    async findAll() {
        throw new Error('Not implemented.');
    }

    async findActive() {
        throw new Error('Not implemented.');
    }

    // Creates a new revision. Throws ConflictError STALE_VERSION when
    // `expectedRevision` is given and the configuration changed since then.
    async update(configuration, { expectedRevision = null } = {}) {
        throw new Error('Not implemented.');
    }

    // An immutable revision (BCK13), also after the configuration is deleted.
    async findRevision(code, revision) {
        throw new Error('Not implemented.');
    }

    async activate(id) {
        throw new Error('Not implemented.');
    }

    async deleteById(id) {
        throw new Error('Not implemented.');
    }
}

module.exports = KitchenConfigurationRepository;
