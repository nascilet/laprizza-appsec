// AA02: OpenID Connect provider.
class ExternalIdentityProvider {
    // Stored with each linked identity, e.g. "google".
    get name() {
        throw new Error('Not implemented.');
    }

    // The caller must keep state, nonce, and codeVerifier until the callback.
    // Returns { authorizationUrl, state, nonce, codeVerifier }.
    async createAuthorizationRequest() {
        throw new Error('Not implemented.');
    }

    // Returns { identity: { issuer, subject, email, name } }, or
    // { providerError, cancelled } when the provider refused. Throws on an invalid callback.
    async completeAuthorization({ callbackPath, state, nonce, codeVerifier }) {
        throw new Error('Not implemented.');
    }
}

module.exports = ExternalIdentityProvider;
