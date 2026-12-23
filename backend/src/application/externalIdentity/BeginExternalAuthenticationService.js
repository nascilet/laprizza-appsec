class BeginExternalAuthenticationService {
    constructor(externalIdentityProvider) {
        this.externalIdentityProvider = externalIdentityProvider;
    }

    // Returns { authorizationUrl, state, nonce, codeVerifier }.
    async execute() {
        return this.externalIdentityProvider.createAuthorizationRequest();
    }
}

module.exports = BeginExternalAuthenticationService;
