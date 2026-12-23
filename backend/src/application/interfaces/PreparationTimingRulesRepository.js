class PreparationTimingRulesRepository {
    // Throws ConflictError when the version already exists.
    async create(rules, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Stores the status changes of an existing version.
    async save(rules, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findByVersion(version, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findActive(transaction = null) {
        throw new Error('Not implemented.');
    }

    // Most recent first.
    async findAll() {
        throw new Error('Not implemented.');
    }
}

module.exports = PreparationTimingRulesRepository;
