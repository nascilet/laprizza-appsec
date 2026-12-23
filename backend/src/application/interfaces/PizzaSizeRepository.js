class PizzaSizeRepository {
    // Stores a new pizza size under its code; ConflictError if it is taken.
    async create(pizzaSize) {
        throw new Error('Not implemented.');
    }

    // Stores the changes of an existing pizza size.
    async save(pizzaSize) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    async findByName(name) {
        throw new Error('Not implemented.');
    }

    async search(name) {
        throw new Error('Not implemented.');
    }

    async deleteById(id) {
        throw new Error('Not implemented.');
    }

    async isReferenced(id) {
        throw new Error('Not implemented.');
    }
}

module.exports = PizzaSizeRepository;