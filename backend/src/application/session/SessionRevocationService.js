// AA04: logout revokes the session so that it cannot be reused.
class SessionRevocationService {
    constructor(revokedSessionRepository) {
        if (!revokedSessionRepository) {
            throw new Error('SessionRevocationService requer RevokedSessionRepository.');
        }

        this.revokedSessionRepository = revokedSessionRepository;
    }

    async isRevoked(sessionId) {
        return this.revokedSessionRepository.isRevoked(sessionId);
    }

    async revoke({ sessionId, expiresAt }) {
        if (typeof sessionId !== 'string' || !sessionId) {
            return;
        }

        await this.revokedSessionRepository.revoke(sessionId, expiresAt);
    }
}

module.exports = SessionRevocationService;
