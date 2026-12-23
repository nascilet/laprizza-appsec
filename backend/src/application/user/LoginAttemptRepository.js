class LoginAttemptRepository {
    async findByIdentifier(identifier, now) {
        throw new Error('Método findByIdentifier não implementado.');
    }

    async registerFailure(identifier, now, windowMs) {
        throw new Error('Método registerFailure não implementado.');
    }

    async lock(identifier, lockedUntil) {
        throw new Error('Método lock não implementado.');
    }

    async reset(identifier) {
        throw new Error('Método reset não implementado.');
    }
}

module.exports = LoginAttemptRepository;
