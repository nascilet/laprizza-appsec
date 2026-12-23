class AllergenRepository {
    // Stores a new allergen under its code; ConflictError if it is taken.
    async create(allergen) {
        throw new Error('Not implemented.');
    }

    // Stores the changes of an existing allergen.
    async save(allergen) {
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

module.exports = AllergenRepository;
