const ExternalIdentityRepository = require('../../../application/interfaces/ExternalIdentityRepository');
const ConflictError = require('../../../application/errors/ConflictError');
const ExternalIdentityModel = require('../models/ExternalIdentityModel');
const { isDuplicateKeyError } = require('../duplicateKey');

function toIdentityData(identity) {
    if (!identity) {
        return null;
    }

    return {
        id: String(identity._id),
        userId: String(identity.userId),
        issuer: identity.issuer,
        subject: identity.subject,
        provider: identity.provider
    };
}

class MongoExternalIdentityRepository extends ExternalIdentityRepository {
    async findByUserId(userId, provider) {
        return toIdentityData(
            await ExternalIdentityModel.findOne({ userId, provider }).lean()
        );
    }

    async findByIssuerAndSubject(issuer, subject) {
        return toIdentityData(
            await ExternalIdentityModel.findOne({ issuer, subject }).lean()
        );
    }

    async create({ userId, issuer, subject, provider }, transaction = null) {
        try {
            const [identity] = await ExternalIdentityModel.create(
                [{ userId, issuer, subject, provider }],
                { session: transaction }
            );

            return toIdentityData(identity);
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                throw new ConflictError('A identidade externa já está associada.');
            }

            throw error;
        }
    }
}

module.exports = MongoExternalIdentityRepository;
