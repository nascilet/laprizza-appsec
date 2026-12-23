
class ProductRepository {
    async create(product) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    // The products found, in no particular order.
    async findByIds(ids) {
        throw new Error('Not implemented.');
    }

    async update(product, options = {}) {
        throw new Error('Not implemented.');
    }

    async search(filters) {
        throw new Error('Not implemented.');
    }

    async isUsedInDefaultPizzaConfiguration(productId) {
        throw new Error('Not implemented.');
    }

    async isUsedInRecipe(productId) {
        throw new Error('Not implemented.');
    }
    // Atomic; rejects a change that would make stock negative.
    async adjustStock(productId, delta) {
        throw new Error('Not implemented.');
    }
}

module.exports = ProductRepository;
