const ConflictError = require('../errors/ConflictError');

// Checked before redirecting, so the user is not sent to the provider in vain.
class StartExternalIdentityLinkService {
    constructor({ externalIdentityRepository, externalIdentityProvider }) {
        this.externalIdentityRepository = externalIdentityRepository;
        this.externalIdentityProvider = externalIdentityProvider;
    }

    async execute(userId) {
        const existing = await this.externalIdentityRepository.findByUserId(
            userId,
            this.externalIdentityProvider.name
        );

        if (existing) {
            const error = new ConflictError('A conta já tem Google associado.');
            error.reason = 'google_already_linked';
            throw error;
        }
    }
}

module.exports = StartExternalIdentityLinkService;
