class PasswordResetTokenRepository {
    async create(resetToken, session = null) {
        throw new Error('Método create não implementado.');
    }

    async findByTokenHash(tokenHash) {
        throw new Error('Método findByTokenHash não implementado.');
    }

    async findLatestByUserId(userId) {
        throw new Error('Método findLatestByUserId não implementado.');
    }


    async consumeIfUsable(tokenHash, now, session = null) {
        throw new Error('Método consumeIfUsable não implementado.');
    }

    async deleteUnusedByUserId(userId, session = null) {
        throw new Error('Método deleteUnusedByUserId não implementado.');
    }
}

module.exports = PasswordResetTokenRepository;
