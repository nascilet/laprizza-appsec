'use strict';

// In-process stand-in for Google's OpenID Connect endpoints. It replaces
// globalThis.fetch (used by openid-client) so that the real
// GoogleExternalIdentityProvider can be tested without network access:
// discovery, JWKS and the token endpoint answer like Google, and the ID token
// is a real RS256 JWT whose claims each test can tamper with.

const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const ISSUER = 'https://accounts.google.com';
const DISCOVERY_URL = `${ISSUER}/.well-known/openid-configuration`;
const AUTHORIZATION_ENDPOINT = `${ISSUER}/o/oauth2/v2/auth`;
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';
const KEY_ID = 'laprizza-test-key';

function json(body, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' }
    });
}

function base64UrlSha256(value) {
    return crypto.createHash('sha256').update(value).digest('base64url');
}

class FakeGoogleIdentityProvider {
    constructor({ clientId }) {
        this.clientId = clientId;
        this.keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
        this.originalFetch = null;
        this.reset();
    }

    reset() {
        this.available = true;
        // code -> { identity, nonce, codeChallenge, used }
        this.codes = new Map();
        this.tokenRequests = [];
        // Claims merged into the next ID token (to simulate a tampered token).
        this.idTokenOverrides = {};
    }

    install() {
        this.originalFetch = globalThis.fetch;
        globalThis.fetch = (input, init) => this.#handle(input, init);
    }

    uninstall() {
        if (this.originalFetch) {
            globalThis.fetch = this.originalFetch;
            this.originalFetch = null;
        }
    }

    // What Google does when the user signs in on its page: it issues an
    // authorization code bound to the request parameters.
    approve(authorizationUrl, identity) {
        const url = new URL(authorizationUrl);
        const code = crypto.randomBytes(16).toString('hex');

        this.codes.set(code, {
            identity,
            nonce: url.searchParams.get('nonce'),
            codeChallenge: url.searchParams.get('code_challenge'),
            used: false
        });

        return { code, state: url.searchParams.get('state') };
    }

    async #handle(input, init = {}) {
        const url = typeof input === 'string' ? input : input.url;

        if (!url.startsWith(ISSUER) && !url.startsWith('https://oauth2.googleapis.com') &&
            !url.startsWith('https://www.googleapis.com')) {
            return this.originalFetch(input, init);
        }

        if (!this.available) {
            throw new TypeError('fetch failed: identity provider unavailable');
        }

        if (url === DISCOVERY_URL) {
            return json({
                issuer: ISSUER,
                authorization_endpoint: AUTHORIZATION_ENDPOINT,
                token_endpoint: TOKEN_ENDPOINT,
                jwks_uri: JWKS_URI,
                response_types_supported: ['code'],
                subject_types_supported: ['public'],
                id_token_signing_alg_values_supported: ['RS256'],
                scopes_supported: ['openid', 'email', 'profile'],
                token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
                code_challenge_methods_supported: ['S256']
            });
        }

        if (url === JWKS_URI) {
            const jwk = this.keys.publicKey.export({ format: 'jwk' });
            return json({ keys: [{ ...jwk, kid: KEY_ID, alg: 'RS256', use: 'sig' }] });
        }

        if (url === TOKEN_ENDPOINT) {
            return this.#token(init);
        }

        return json({ error: 'not_found' }, 404);
    }

    #token(init) {
        const body = new URLSearchParams(init.body?.toString() ?? '');
        this.tokenRequests.push(Object.fromEntries(body));

        const grant = this.codes.get(body.get('code'));

        if (!grant || grant.used) {
            return json({ error: 'invalid_grant', error_description: 'Bad Request' }, 400);
        }

        grant.used = true;

        // PKCE: the verifier must match the challenge sent to the authorization endpoint.
        if (base64UrlSha256(body.get('code_verifier') ?? '') !== grant.codeChallenge) {
            return json({ error: 'invalid_grant', error_description: 'Missing code verifier.' }, 400);
        }

        const now = Math.floor(Date.now() / 1000);

        const claims = {
            iss: ISSUER,
            aud: this.clientId,
            sub: grant.identity.subject,
            email: grant.identity.email,
            email_verified: grant.identity.emailVerified ?? true,
            name: grant.identity.name,
            nonce: grant.nonce,
            iat: now,
            exp: now + 3600,
            ...this.idTokenOverrides
        };

        return json({
            access_token: `ya29.${crypto.randomBytes(16).toString('hex')}`,
            token_type: 'Bearer',
            expires_in: 3599,
            scope: 'openid email profile',
            id_token: jwt.sign(claims, this.keys.privateKey, { algorithm: 'RS256', keyid: KEY_ID })
        });
    }
}

module.exports = {
    FakeGoogleIdentityProvider,
    ISSUER,
    AUTHORIZATION_ENDPOINT,
    base64UrlSha256
};
