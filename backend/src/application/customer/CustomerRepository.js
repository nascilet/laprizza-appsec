class CustomerRepository {
    async findById(id) {
        throw new Error('Método findById não implementado.');
    }

    async findByUserId(userId) {
        throw new Error('Método findByUserId não implementado.');
    }

    async create(customerData) {
        throw new Error('Método create não implementado.');
    }

    async findAll(filters = {}) {
        throw new Error('Método findAll não implementado.');
    }

    async updateById(id, updates) {
        throw new Error('Método updateById não implementado.');
    }
}

module.exports = CustomerRepository;