class UserRepository {
    async findById(id) {
        throw new Error('Método findById não implementado.');
    }

    async findByEmail(email) {
        throw new Error('Método findByEmail não implementado.');
    }

    async findByEmailWithPassword(email) {
        throw new Error(
            'Método findByEmailWithPassword não implementado.'
        );
    }

    async create(userData) {
        throw new Error('Método create não implementado.');
    }

    async findAll() {
        throw new Error('Método findAll não implementado.');
    }

    async countActiveUsersWithRoleExcept(userId, role) {
        throw new Error(
            'Método countActiveUsersWithRoleExcept não implementado.'
        );
    }

    async updateRoles(id, roles) {
        throw new Error('Método updateRoles não implementado.');
    }

    async updateStatus(id, active, session = null) {
        throw new Error('Método updateStatus não implementado.');
    }

    async updateName(id, name, session = null) {
        throw new Error('Método updateName não implementado.');
    }

    async activateIfInactive(userId, date, session = null, options = {}) {
        throw new Error(
            'Método activateIfInactive não implementado.'
        );
    }

    async updatePasswordIfActive(userId, passwordHash, session = null) {
        throw new Error(
            'Método updatePasswordIfActive não implementado.'
        );
    }
}

module.exports = UserRepository;
