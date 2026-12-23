class SupplierRepository {
    async findById(id) {
        throw new Error('Not implemented.');
    }

    // Returns the Suppliers found; unknown identifiers are simply absent.
    async findByIds(ids) {
        throw new Error('Not implemented.');
    }

    async search(filters = {}) {
        throw new Error('Not implemented.');
    }

    async create(supplier) {
        throw new Error('Not implemented.');
    }

    async update(supplier) {
        throw new Error('Not implemented.');
    }

    // Creates the missing Suppliers and updates the names that are provided;
    // a null name never erases a stored name.
    async upsertMany(suppliers, transaction = null) {
        throw new Error('Not implemented.');
    }

    async deleteById(id) {
        throw new Error('Not implemented.');
    }

    // True when any SupplierScenario lists the Supplier.
    async isReferenced(id) {
        throw new Error('Not implemented.');
    }
}

module.exports = SupplierRepository;
