'use strict';

const ExternalIdentityProvider = require('../../application/interfaces/ExternalIdentityProvider');

const GOOGLE_ISSUER = 'https://accounts.google.com';
const ACCEPTED_ISSUERS = [GOOGLE_ISSUER, 'accounts.google.com'];

function requiredEnv(name) {
    const value = process.env[name];

    if (!value) {
        throw new Error(`${name} não configurado.`);
    }

    return value;
}

// AA02: authorization code flow with PKCE.
class GoogleExternalIdentityProvider extends ExternalIdentityProvider {
    #clientPromise = null;

    get name() {
        return 'google';
    }

    async #client() {
        if (!this.#clientPromise) {
            this.#clientPromise = (async () => {
                const oidc = await import('openid-client');

                const config = await oidc.discovery(
                    new URL(GOOGLE_ISSUER),
                    requiredEnv('GOOGLE_CLIENT_ID'),
                    requiredEnv('GOOGLE_CLIENT_SECRET')
                );

                return { oidc, config };
            })().catch(error => {
                this.#clientPromise = null;
                throw error;
            });
        }

        return this.#clientPromise;
    }

    async createAuthorizationRequest() {
        const { oidc, config } = await this.#client();

        const state = oidc.randomState();
        const nonce = oidc.randomNonce();
        const codeVerifier = oidc.randomPKCECodeVerifier();
        const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);

        const authorizationUrl = oidc.buildAuthorizationUrl(config, {
            redirect_uri: requiredEnv('GOOGLE_REDIRECT_URI'),
            scope: 'openid email profile',
            response_type: 'code',
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            state,
            nonce
        });

        return {
            authorizationUrl: authorizationUrl.toString(),
            state,
            nonce,
            codeVerifier
        };
    }

    async completeAuthorization({ callbackPath, state, nonce, codeVerifier }) {
        const { oidc, config } = await this.#client();

        const callbackUrl = new URL(callbackPath, requiredEnv('GOOGLE_REDIRECT_URI'));

        const providerError = callbackUrl.searchParams.get('error');

        if (providerError) {
            if (callbackUrl.searchParams.get('state') !== state) {
                throw new Error('Estado OAuth inválido.');
            }

            return {
                providerError,
                cancelled: providerError === 'access_denied'
            };
        }

        // The library validates state, nonce, and PKCE.
        const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
            pkceCodeVerifier: codeVerifier,
            expectedState: state,
            expectedNonce: nonce,
            idTokenExpected: true
        });

        const claims = tokens.claims();

        if (
            !claims ||
            typeof claims.sub !== 'string' ||
            !claims.sub ||
            claims.email_verified !== true ||
            typeof claims.email !== 'string' ||
            !claims.email.trim()
        ) {
            throw new Error('Identidade Google não verificada.');
        }

        if (!ACCEPTED_ISSUERS.includes(claims.iss)) {
            throw new Error('Emissor Google inválido.');
        }

        const email = claims.email.trim().toLowerCase();

        return {
            identity: {
                issuer: claims.iss,
                subject: claims.sub,
                email,
                name: typeof claims.name === 'string' && claims.name.trim()
                    ? claims.name.trim()
                    : email.split('@')[0]
            }
        };
    }
}

module.exports = GoogleExternalIdentityProvider;
