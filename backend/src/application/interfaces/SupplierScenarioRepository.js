class SupplierScenarioRepository {
    async create(scenario, transaction = null) {
        throw new Error('Not implemented.');
    }

    // Replaces the stored scenario only if its version is still
    // `expectedVersion`; returns null otherwise (concurrent revision).
    async replace(scenario, expectedVersion, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    async search(filters = {}) {
        throw new Error('Not implemented.');
    }

    async deleteById(id) {
        throw new Error('Not implemented.');
    }
}

module.exports = SupplierScenarioRepository;
