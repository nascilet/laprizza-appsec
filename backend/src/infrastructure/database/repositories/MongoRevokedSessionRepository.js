const RevokedSessionRepository = require('../../../application/interfaces/RevokedSessionRepository');
const RevokedTokenModel = require('../models/RevokedTokenModel');

class MongoRevokedSessionRepository extends RevokedSessionRepository {
    async isRevoked(sessionId) {
        return Boolean(await RevokedTokenModel.exists({ jti: sessionId }));
    }

    async revoke(sessionId, expiresAt) {
        await RevokedTokenModel.updateOne(
            { jti: sessionId },
            { $setOnInsert: { jti: sessionId, expiresAt } },
            { upsert: true }
        );
    }
}

module.exports = MongoRevokedSessionRepository;
