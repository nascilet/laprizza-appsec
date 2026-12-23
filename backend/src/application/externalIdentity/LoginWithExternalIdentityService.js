const OUTCOMES = Object.freeze({
    AUTHENTICATED: 'AUTHENTICATED',
    ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
    ACCESS_DENIED: 'ACCESS_DENIED',
    ACCOUNT_LINK_REQUIRED: 'ACCOUNT_LINK_REQUIRED',
    REGISTRATION_REQUIRED: 'REGISTRATION_REQUIRED'
});

function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

// AA02/AA03: an unknown identity whose email already has an account must be
// linked from that account; otherwise the user registers.
class LoginWithExternalIdentityService {
    static get OUTCOMES() {
        return OUTCOMES;
    }

    constructor({ externalIdentityRepository, userRepository }) {
        this.externalIdentityRepository = externalIdentityRepository;
        this.userRepository = userRepository;
    }

    async execute(identity) {
        const linked = await this.externalIdentityRepository.findByIssuerAndSubject(
            identity.issuer,
            identity.subject
        );

        if (!linked) {
            const existing = await this.userRepository.findByEmail(
                normalizeEmail(identity.email)
            );

            return {
                outcome: existing
                    ? OUTCOMES.ACCOUNT_LINK_REQUIRED
                    : OUTCOMES.REGISTRATION_REQUIRED
            };
        }

        const user = await this.userRepository.findById(linked.userId);

        if (!user || !user.active) {
            return { outcome: OUTCOMES.ACCOUNT_DISABLED };
        }

        // AA03: no session without active roles.
        if (!Array.isArray(user.roles) || user.roles.length === 0) {
            return { outcome: OUTCOMES.ACCESS_DENIED };
        }

        return {
            outcome: OUTCOMES.AUTHENTICATED,
            user: { id: user.id, roles: [...user.roles] }
        };
    }
}

module.exports = LoginWithExternalIdentityService;
