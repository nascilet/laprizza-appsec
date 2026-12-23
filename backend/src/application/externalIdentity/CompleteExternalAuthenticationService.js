const AuthenticationError = require('../errors/AuthenticationError');

function isVerifiedIdentity(identity) {
    return Boolean(
        identity &&
        typeof identity.issuer === 'string' && identity.issuer &&
        typeof identity.subject === 'string' && identity.subject &&
        typeof identity.email === 'string' && identity.email
    );
}

// AA02: returns a verified identity, or the refusal reported by the provider.
class CompleteExternalAuthenticationService {
    constructor(externalIdentityProvider) {
        this.externalIdentityProvider = externalIdentityProvider;
    }

    async execute({ callbackPath, state, nonce, codeVerifier }) {
        const result = await this.externalIdentityProvider.completeAuthorization({
            callbackPath,
            state,
            nonce,
            codeVerifier
        });

        if (result.providerError) {
            return { refused: true, cancelled: Boolean(result.cancelled) };
        }

        if (!isVerifiedIdentity(result.identity)) {
            throw new AuthenticationError('Identidade externa inválida.');
        }

        return { refused: false, identity: result.identity };
    }
}

module.exports = CompleteExternalAuthenticationService;
