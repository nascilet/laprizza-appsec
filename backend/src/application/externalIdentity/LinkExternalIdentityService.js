const ConflictError = require('../errors/ConflictError');

const OUTCOMES = Object.freeze({
    LINKED: 'LINKED',
    ALREADY_LINKED: 'ALREADY_LINKED',
    ANOTHER_IDENTITY_LINKED: 'ANOTHER_IDENTITY_LINKED',
    LINKED_TO_ANOTHER_ACCOUNT: 'LINKED_TO_ANOTHER_ACCOUNT',
    EMAIL_MISMATCH: 'EMAIL_MISMATCH',
    ACCOUNT_UNAVAILABLE: 'ACCOUNT_UNAVAILABLE'
});

function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

function sameIdentity(linked, identity) {
    return linked.issuer === identity.issuer && linked.subject === identity.subject;
}

// AA02: the identity must not belong to another account and its email must
// match the account email.
class LinkExternalIdentityService {
    static get OUTCOMES() {
        return OUTCOMES;
    }

    constructor({ userRepository, externalIdentityRepository, externalIdentityProvider }) {
        this.userRepository = userRepository;
        this.externalIdentityRepository = externalIdentityRepository;
        this.externalIdentityProvider = externalIdentityProvider;
    }

    async execute({ userId, identity }) {
        const user = await this.userRepository.findById(userId);

        if (!user || !user.active) {
            return { outcome: OUTCOMES.ACCOUNT_UNAVAILABLE };
        }

        const provider = this.externalIdentityProvider.name;

        const existingForUser =
            await this.externalIdentityRepository.findByUserId(user.id, provider);

        if (existingForUser) {
            return {
                outcome: sameIdentity(existingForUser, identity)
                    ? OUTCOMES.ALREADY_LINKED
                    : OUTCOMES.ANOTHER_IDENTITY_LINKED
            };
        }

        const linked = await this.externalIdentityRepository.findByIssuerAndSubject(
            identity.issuer,
            identity.subject
        );

        if (linked) {
            return {
                outcome: linked.userId === user.id
                    ? OUTCOMES.ALREADY_LINKED
                    : OUTCOMES.LINKED_TO_ANOTHER_ACCOUNT
            };
        }

        if (normalizeEmail(user.email) !== normalizeEmail(identity.email)) {
            return { outcome: OUTCOMES.EMAIL_MISMATCH };
        }

        try {
            await this.externalIdentityRepository.create({
                userId: user.id,
                issuer: identity.issuer,
                subject: identity.subject,
                provider
            });
        } catch (error) {
            // A concurrent attempt may have linked an identity meanwhile.
            if (error instanceof ConflictError) {
                return { outcome: OUTCOMES.ANOTHER_IDENTITY_LINKED };
            }

            throw error;
        }

        return { outcome: OUTCOMES.LINKED };
    }
}

module.exports = LinkExternalIdentityService;
