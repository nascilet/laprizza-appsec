// AA04: sessions ended by logout must not be reused until they expire.
class RevokedSessionRepository {
    async isRevoked(sessionId) {
        throw new Error('Not implemented.');
    }

    // Idempotent.
    async revoke(sessionId, expiresAt) {
        throw new Error('Not implemented.');
    }
}

module.exports = RevokedSessionRepository;
