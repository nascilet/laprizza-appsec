class PizzaComponentTypeRepository {
    async save(type) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    async search(name) {
        throw new Error('Not implemented.');
    }

    async findByAssemblyOrder(order) {
        throw new Error('Not implemented.');
    }

    async deleteById(id) {
        throw new Error('Not implemented.');
    }

    async isReferenced(id) {
        throw new Error('Not implemented.');
    }

    async hasPredefinedPizzaCardinalityViolation(typeId,minComponents,maxComponents) {
        throw new Error('Not implemented.');
    }
}

module.exports = PizzaComponentTypeRepository;
