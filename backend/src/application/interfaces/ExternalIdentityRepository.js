// An identity is unique by issuer and subject; a user has at most one per provider.
class ExternalIdentityRepository {
    async findByUserId(userId, provider) {
        throw new Error('Not implemented.');
    }

    async findByIssuerAndSubject(issuer, subject) {
        throw new Error('Not implemented.');
    }

    // Throws ConflictError when the identity or the user/provider pair is already linked.
    async create({ userId, issuer, subject, provider }, transaction = null) {
        throw new Error('Not implemented.');
    }
}

module.exports = ExternalIdentityRepository;
