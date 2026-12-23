'use strict';

// AA02 - External Identity Provider Integration.
//
// The real application and the real GoogleExternalIdentityProvider
// (openid-client) are used; only Google's HTTP endpoints are simulated, so the
// authorization request, PKCE, state, nonce and ID token checks are the
// production ones.

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const request = require('supertest');
const jwt = require('jsonwebtoken');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const CustomerModel = require('../../../src/infrastructure/database/models/CustomerModel');
const ExternalIdentityModel = require('../../../src/infrastructure/database/models/ExternalIdentityModel');
const RevokedTokenModel = require('../../../src/infrastructure/database/models/RevokedTokenModel');
const { COOKIE_NAME } = require('../../../src/presentation/security/SessionManager');
const { ROLES } = require('../../../src/domain/user/Role');

const { startFullApp, createLocalUser, cookieFrom, setCookieHeader } = require('../../helpers/fullApp');
const {
    FakeGoogleIdentityProvider,
    ISSUER,
    AUTHORIZATION_ENDPOINT,
    base64UrlSha256
} = require('../../helpers/fakeGoogleIdentityProvider');

const FLOW_COOKIE = 'laprizza_google_flow';
const PENDING_COOKIE = 'laprizza_google_registration';
const FRONTEND = 'http://localhost:4200';
const CLIENT_ID = 'laprizza-test-client';
const REDIRECT_URI = 'http://localhost:3000/api/auth/google/callback';

describe('AA02 - External identity provider (Google OIDC)', () => {
    const google = new FakeGoogleIdentityProvider({ clientId: CLIENT_ID });

    let server;
    let app;

    const identity = (overrides = {}) => ({
        subject: crypto.randomUUID(),
        email: `${crypto.randomUUID()}@gmail.com`,
        name: 'Google User',
        ...overrides
    });

    // GET /auth/google -> { authorizationUrl, flowCookie }.
    async function startLogin() {
        const response = await request(app).get('/api/auth/google');

        assert.equal(response.status, 302, JSON.stringify(response.headers));

        return {
            response,
            authorizationUrl: response.headers.location,
            flowCookie: cookieFrom(response, FLOW_COOKIE)
        };
    }

    const callback = (query, cookie) => {
        const call = request(app).get(`/api/auth/google/callback?${new URLSearchParams(query)}`);
        return cookie ? call.set('Cookie', cookie) : call;
    };

    // Complete login: start, approve at "Google", come back to the callback.
    async function loginWithGoogle(who) {
        const { authorizationUrl, flowCookie } = await startLogin();
        const { code, state } = google.approve(authorizationUrl, who);

        return callback({ code, state }, flowCookie);
    }

    const location = response => new URL(response.headers.location);

    function assertNoSession(response) {
        assert.equal(cookieFrom(response, COOKIE_NAME), null, 'no LaPrizza session may be created');
    }

    function assertLoginError(response, code) {
        assert.equal(response.status, 303);
        assert.equal(location(response).origin, FRONTEND);
        assert.equal(location(response).pathname, '/login');
        assert.equal(location(response).searchParams.get('error'), code);
        assertNoSession(response);
    }

    async function linkedUser({ who = identity(), ...userOverrides } = {}) {
        const user = await createLocalUser({ email: who.email, ...userOverrides });

        await ExternalIdentityModel.create({
            userId: user._id,
            issuer: ISSUER,
            subject: who.subject,
            provider: 'google'
        });

        return { user, who };
    }

    before(async () => {
        google.install();
        server = await startFullApp();
        app = server.app;
    }, { timeout: 120000 });

    after(async () => {
        google.uninstall();
        await server?.stop();
    });

    beforeEach(async () => {
        google.reset();
        await server.clearDatabase();
    });

    // These run first, before the provider has cached Google's discovery document.
    describe('provider configuration and availability', () => {
        test('missing OIDC configuration does not grant access and shows a safe error', async () => {
            const previous = process.env.GOOGLE_CLIENT_ID;
            delete process.env.GOOGLE_CLIENT_ID;

            try {
                const response = await request(app).get('/api/auth/google');

                assertLoginError(response, 'google_unavailable');
                assert.equal(cookieFrom(response, FLOW_COOKIE), null);
                assert.ok(!response.headers.location.includes('laprizza-test-secret'));
            } finally {
                process.env.GOOGLE_CLIENT_ID = previous;
            }
        });

        test('an unavailable identity provider does not grant access', async () => {
            google.available = false;

            const response = await request(app).get('/api/auth/google');

            assertLoginError(response, 'google_unavailable');
        });

        test('the login works again once the provider is back', async () => {
            const { authorizationUrl } = await startLogin();

            assert.ok(authorizationUrl.startsWith(AUTHORIZATION_ENDPOINT));
        });
    });

    describe('authorization request', () => {
        test('redirects the browser to Google with the OIDC parameters, the configured redirect URI and PKCE (S256)', async () => {
            const { authorizationUrl } = await startLogin();
            const params = new URL(authorizationUrl).searchParams;

            assert.ok(authorizationUrl.startsWith(AUTHORIZATION_ENDPOINT));
            assert.equal(params.get('client_id'), CLIENT_ID);
            assert.equal(params.get('redirect_uri'), REDIRECT_URI);
            assert.equal(params.get('response_type'), 'code');
            assert.deepEqual(params.get('scope').split(' ').sort(), ['email', 'openid', 'profile']);
            assert.equal(params.get('code_challenge_method'), 'S256');
            assert.match(params.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
            assert.ok(params.get('state'));
            assert.ok(params.get('nonce'));
        });

        test('never sends the client secret to the browser', async () => {
            const { response, authorizationUrl } = await startLogin();

            assert.ok(!authorizationUrl.includes('laprizza-test-secret'));
            assert.ok(!JSON.stringify(response.headers).includes('laprizza-test-secret'));
        });

        test('each login uses a fresh state, nonce and code challenge', async () => {
            const first = new URL((await startLogin()).authorizationUrl).searchParams;
            const second = new URL((await startLogin()).authorizationUrl).searchParams;

            for (const name of ['state', 'nonce', 'code_challenge']) {
                assert.notEqual(first.get(name), second.get(name), name);
            }
        });

        test('keeps the flow in an encrypted, HttpOnly, short-lived cookie restricted to the Google routes', async () => {
            const { response, authorizationUrl } = await startLogin();
            const header = setCookieHeader(response, FLOW_COOKIE);
            const params = new URL(authorizationUrl).searchParams;

            assert.match(header, /;\s*HttpOnly/i);
            assert.match(header, /;\s*SameSite=Lax/i);
            assert.match(header, /;\s*Path=\/api\/auth\/google/i);
            assert.match(header, /;\s*Max-Age=600/i);

            // Neither the state, the nonce nor the PKCE verifier is readable in the cookie.
            const value = decodeURIComponent(header.split(';')[0].split('=')[1]);
            assert.ok(!value.includes(params.get('state')));
            assert.ok(!value.includes(params.get('nonce')));
        });
    });

    describe('successful login', () => {
        test('a linked, active user returns to the application with a LaPrizza session', async () => {
            const { user, who } = await linkedUser({ roles: [ROLES.CUSTOMER] });

            const response = await loginWithGoogle(who);

            assert.equal(response.status, 303);
            assert.equal(response.headers.location, `${FRONTEND}/account`);

            const session = cookieFrom(response, COOKIE_NAME);
            assert.ok(session);

            const me = await request(app).get('/api/users/me').set('Cookie', session);
            assert.equal(me.status, 200);
            assert.equal(me.body.id, String(user._id));
            assert.deepEqual(me.body.roles, [ROLES.CUSTOMER]);
        });

        test('the code exchange sends the PKCE verifier that matches the challenge and the same redirect URI', async () => {
            const { who } = await linkedUser();
            const { authorizationUrl, flowCookie } = await startLogin();
            const { code, state } = google.approve(authorizationUrl, who);

            await callback({ code, state }, flowCookie);

            assert.equal(google.tokenRequests.length, 1);
            const [tokenRequest] = google.tokenRequests;

            assert.equal(tokenRequest.grant_type, 'authorization_code');
            assert.equal(tokenRequest.code, code);
            assert.equal(tokenRequest.redirect_uri, REDIRECT_URI);
            assert.equal(
                base64UrlSha256(tokenRequest.code_verifier),
                new URL(authorizationUrl).searchParams.get('code_challenge')
            );
        });

        test('the session is the same secure cookie used by the local login (HttpOnly, SameSite=Lax, one hour)', async () => {
            const { who } = await linkedUser();

            const header = setCookieHeader(await loginWithGoogle(who), COOKIE_NAME);

            assert.match(header, /;\s*HttpOnly/i);
            assert.match(header, /;\s*SameSite=Lax/i);
            assert.match(header, /;\s*Max-Age=3600/i);
        });

        test('Google tokens are never exposed to the browser', async () => {
            const { who } = await linkedUser();

            const response = await loginWithGoogle(who);
            const exposed = JSON.stringify({ headers: response.headers, body: response.body });

            assert.ok(!exposed.includes('ya29.'), 'access token exposed');
            assert.ok(!/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/.test(response.headers.location), 'ID token exposed');
            assert.ok(!exposed.includes('id_token') && !exposed.includes('access_token'));
        });

        test('the account is resolved by issuer and subject, even if the Google email changed', async () => {
            const { user, who } = await linkedUser();

            const response = await loginWithGoogle({ ...who, email: 'new-address@gmail.com' });

            const session = cookieFrom(response, COOKIE_NAME);
            const me = await request(app).get('/api/users/me').set('Cookie', session);
            assert.equal(me.body.id, String(user._id));
        });

        test('no password is collected or stored for a Google account', async () => {
            const who = identity();

            const response = await loginWithGoogle(who);
            const pending = cookieFrom(response, PENDING_COOKIE);

            const registration = await request(app)
                .post('/api/auth/google/registration')
                .set('Origin', FRONTEND)
                .set('Cookie', pending)
                .send({ phoneNumber: '+351912345678', password: 'ignored-password' });

            assert.equal(registration.status, 201);

            const user = await UserModel.findOne({ email: who.email }).select('+passwordHash').lean();
            assert.equal(user.externalOnly, true);
            assert.equal(user.passwordHash, undefined);
            assert.ok(!JSON.stringify(user).includes('ignored-password'));
        });
    });

    describe('identity verification', () => {
        const rejectedCallbacks = {
            'a state that does not match the flow': async () => {
                const { who } = await linkedUser();
                const { authorizationUrl, flowCookie } = await startLogin();
                const { code } = google.approve(authorizationUrl, who);
                return callback({ code, state: 'forged-state' }, flowCookie);
            },
            'a callback without the flow cookie (missing state)': async () => {
                const { who } = await linkedUser();
                const { authorizationUrl } = await startLogin();
                const { code, state } = google.approve(authorizationUrl, who);
                return callback({ code, state });
            },
            'a tampered flow cookie': async () => {
                const { who } = await linkedUser();
                const { authorizationUrl, flowCookie } = await startLogin();
                const { code, state } = google.approve(authorizationUrl, who);
                const value = flowCookie.split('=')[1];
                const tampered = `${FLOW_COOKIE}=${value.slice(0, -4)}AAAA`;
                return callback({ code, state }, tampered);
            },
            'a flow started more than ten minutes ago': async () => {
                const { who } = await linkedUser();
                const realNow = Date.now;
                Date.now = () => realNow() - 11 * 60 * 1000;
                let started;
                try {
                    started = await startLogin();
                } finally {
                    Date.now = realNow;
                }
                const { code, state } = google.approve(started.authorizationUrl, who);
                return callback({ code, state }, started.flowCookie);
            },
            'an ID token with another nonce': async () => {
                const { who } = await linkedUser();
                google.idTokenOverrides = { nonce: 'replayed-nonce' };
                return loginWithGoogle(who);
            },
            // The ID token is only taken from the back-channel code exchange
            // (OIDC Core 3.1.3.7: there TLS authenticates it); a token put in
            // the browser redirect is never trusted.
            'an ID token injected in the callback URL instead of a code': async () => {
                const { who } = await linkedUser();
                const { authorizationUrl, flowCookie } = await startLogin();
                const state = new URL(authorizationUrl).searchParams.get('state');
                const idToken = jwt.sign(
                    { iss: ISSUER, aud: CLIENT_ID, sub: who.subject, email: who.email, email_verified: true },
                    google.keys.privateKey,
                    { algorithm: 'RS256', expiresIn: 600 }
                );
                return callback({ id_token: idToken, state }, flowCookie);
            },
            'an ID token from another issuer': async () => {
                const { who } = await linkedUser();
                google.idTokenOverrides = { iss: 'https://evil.example.com' };
                return loginWithGoogle(who);
            },
            'an ID token for another client (audience)': async () => {
                const { who } = await linkedUser();
                google.idTokenOverrides = { aud: 'another-client' };
                return loginWithGoogle(who);
            },
            'an expired ID token': async () => {
                const { who } = await linkedUser();
                const past = Math.floor(Date.now() / 1000) - 7200;
                google.idTokenOverrides = { iat: past, exp: past + 600 };
                return loginWithGoogle(who);
            },
            'an identity whose email is not verified': async () => {
                const { who } = await linkedUser();
                return loginWithGoogle({ ...who, emailVerified: false });
            },
            'an invalid authorization code': async () => {
                await linkedUser();
                const { authorizationUrl, flowCookie } = await startLogin();
                const state = new URL(authorizationUrl).searchParams.get('state');
                return callback({ code: 'not-issued-by-google', state }, flowCookie);
            }
        };

        for (const [name, run] of Object.entries(rejectedCallbacks)) {
            test(`rejects ${name} without creating a session`, async () => {
                const response = await run();

                assertLoginError(response, 'google_auth_failed');
            });
        }

        test('the flow cannot be reused after completion', async () => {
            const { who } = await linkedUser();
            const { authorizationUrl, flowCookie } = await startLogin();
            const { code, state } = google.approve(authorizationUrl, who);

            const first = await callback({ code, state }, flowCookie);
            assert.ok(cookieFrom(first, COOKIE_NAME));

            // The callback deletes the flow cookie...
            assert.match(setCookieHeader(first, FLOW_COOKIE), /Expires=Thu, 01 Jan 1970/i);

            // ...and replaying the same callback does not open another session.
            const replay = await callback({ code, state }, flowCookie);
            assertLoginError(replay, 'google_auth_failed');
        });
    });

    describe('account resolution', () => {
        test('an unlinked identity goes to registration, without a session, keeping only a sealed pending identity', async () => {
            const who = identity();

            const response = await loginWithGoogle(who);

            assert.equal(response.status, 303);
            assert.equal(response.headers.location, `${FRONTEND}/register?google=1`);
            assertNoSession(response);

            const pending = setCookieHeader(response, PENDING_COOKIE);
            assert.match(pending, /;\s*HttpOnly/i);
            assert.ok(!decodeURIComponent(pending).includes(who.email));

            const details = await request(app)
                .get('/api/auth/google/registration')
                .set('Cookie', pending.split(';')[0]);
            assert.equal(details.status, 200);
            assert.deepEqual(details.body, { name: who.name, email: who.email });
        });

        test('the registration creates a Customer account linked by issuer and subject and signs the user in', async () => {
            const who = identity();
            const pending = cookieFrom(await loginWithGoogle(who), PENDING_COOKIE);

            const response = await request(app)
                .post('/api/auth/google/registration')
                .set('Origin', FRONTEND)
                .set('Cookie', pending)
                .send({ phoneNumber: '+351912345678' });

            assert.equal(response.status, 201);
            assert.ok(cookieFrom(response, COOKIE_NAME));

            const user = await UserModel.findOne({ email: who.email }).lean();
            assert.deepEqual(user.roles, [ROLES.CUSTOMER]);

            const link = await ExternalIdentityModel.findOne({ userId: user._id }).lean();
            assert.equal(link.issuer, ISSUER);
            assert.equal(link.subject, who.subject);
            assert.ok(await CustomerModel.findOne({ userId: String(user._id) }));

            // The next Google login goes straight in.
            const again = await loginWithGoogle(who);
            assert.equal(again.headers.location, `${FRONTEND}/account`);
        });

        test('the registration is refused from another origin', async () => {
            const pending = cookieFrom(await loginWithGoogle(identity()), PENDING_COOKIE);

            const response = await request(app)
                .post('/api/auth/google/registration')
                .set('Origin', 'https://evil.example.com')
                .set('Cookie', pending)
                .send({ phoneNumber: '+351912345678' });

            assert.equal(response.status, 403);
            assert.equal(await UserModel.countDocuments(), 0);
        });

        test('a matching email alone does not link or sign in to an existing local account', async () => {
            const existing = await createLocalUser({ roles: [ROLES.MANAGER] });

            const response = await loginWithGoogle(identity({ email: existing.email }));

            assertLoginError(response, 'account_link_required');
            assert.equal(await ExternalIdentityModel.countDocuments(), 0);
        });

        test('a linked but inactive account is denied', async () => {
            const { who } = await linkedUser({ active: false, activatedAt: null });

            assertLoginError(await loginWithGoogle(who), 'account_disabled');
        });

        test('a linked account without roles is denied', async () => {
            const { who } = await linkedUser({ roles: [] });

            assertLoginError(await loginWithGoogle(who), 'access_denied');
        });
    });

    describe('provider errors', () => {
        test('cancelling at Google does not create a session and does not contact the token endpoint', async () => {
            await linkedUser();
            const { authorizationUrl, flowCookie } = await startLogin();
            const state = new URL(authorizationUrl).searchParams.get('state');

            const response = await callback({ error: 'access_denied', state }, flowCookie);

            assertLoginError(response, 'google_login_cancelled');
            assert.equal(google.tokenRequests.length, 0);
        });

        test('another provider error is reported as a failed authentication', async () => {
            const { authorizationUrl, flowCookie } = await startLogin();
            const state = new URL(authorizationUrl).searchParams.get('state');

            assertLoginError(await callback({ error: 'server_error', state }, flowCookie), 'google_auth_failed');
        });

        test('a provider error with a forged state is rejected', async () => {
            const { flowCookie } = await startLogin();

            assertLoginError(
                await callback({ error: 'access_denied', state: 'forged' }, flowCookie),
                'google_auth_failed'
            );
        });

        test('the provider becoming unavailable during the code exchange does not grant access', async () => {
            const { who } = await linkedUser();
            const { authorizationUrl, flowCookie } = await startLogin();
            const { code, state } = google.approve(authorizationUrl, who);

            google.available = false;

            assertLoginError(await callback({ code, state }, flowCookie), 'google_auth_failed');
        });
    });

    describe('session and authorization', () => {
        test('the Google session follows the internal roles: a Customer cannot reach administration', async () => {
            const { who } = await linkedUser({ roles: [ROLES.CUSTOMER] });
            const session = cookieFrom(await loginWithGoogle(who), COOKIE_NAME);

            assert.equal((await request(app).get('/api/users').set('Cookie', session)).status, 403);
            assert.equal((await request(app).get('/api/users')).status, 401);
        });

        test('logout ends the Google session and it cannot be reused', async () => {
            const { who } = await linkedUser();
            const session = cookieFrom(await loginWithGoogle(who), COOKIE_NAME);

            const csrf = await request(app).get('/api/auth/csrf').set('Cookie', session);

            const logout = await request(app)
                .post('/api/auth/logout')
                .set('Cookie', session)
                .set('X-CSRF-Token', csrf.body.csrfToken);

            assert.equal(logout.status, 200);
            assert.equal(await RevokedTokenModel.countDocuments(), 1);
            assert.equal((await request(app).get('/api/users/me').set('Cookie', session)).status, 401);
        });

        test('a Google session is refused once the account is deactivated', async () => {
            const { user, who } = await linkedUser();
            const session = cookieFrom(await loginWithGoogle(who), COOKIE_NAME);

            await UserModel.updateOne({ _id: user._id }, { active: false, activatedAt: null });

            assert.equal((await request(app).get('/api/users/me').set('Cookie', session)).status, 401);
        });
    });

    describe('linking Google to an existing account', () => {
        async function startLink(user) {
            const login = await request(app)
                .post('/api/auth/login')
                .send({ email: user.email, password: 'Forno a lenha 2026' });
            const session = cookieFrom(login, COOKIE_NAME);
            const csrf = await request(app).get('/api/auth/csrf').set('Cookie', session);

            const response = await request(app)
                .post('/api/auth/google/link')
                .set('Cookie', session)
                .set('X-CSRF-Token', csrf.body.csrfToken);

            return { response, session };
        }

        test('links the Google identity explicitly from the signed-in account and keeps its roles', async () => {
            const user = await createLocalUser({ roles: [ROLES.MANAGER, ROLES.CUSTOMER] });
            const { response, session } = await startLink(user);

            assert.equal(response.status, 200);

            const flowCookie = cookieFrom(response, FLOW_COOKIE);
            const { code, state } = google.approve(
                response.body.authorizationUrl,
                identity({ email: user.email })
            );

            const result = await callback({ code, state }, `${flowCookie}; ${session}`);

            assert.equal(result.headers.location, `${FRONTEND}/account/security?success=google_linked`);

            const reloaded = await UserModel.findById(user._id).lean();
            assert.deepEqual(reloaded.roles, [ROLES.MANAGER, ROLES.CUSTOMER]);
            assert.equal(await ExternalIdentityModel.countDocuments({ userId: user._id }), 1);
        });

        test('an identity already linked to another account cannot be reassigned', async () => {
            const { who } = await linkedUser();
            const other = await createLocalUser({ email: `other-${who.email}` });
            const { response, session } = await startLink(other);

            const { code, state } = google.approve(response.body.authorizationUrl, who);
            const result = await callback(
                { code, state },
                `${cookieFrom(response, FLOW_COOKIE)}; ${session}`
            );

            assert.equal(
                result.headers.location,
                `${FRONTEND}/account/security?error=google_already_linked_elsewhere`
            );
            assert.equal(await ExternalIdentityModel.countDocuments({ userId: other._id }), 0);
        });

        test('starting a link requires a session', async () => {
            const response = await request(app).post('/api/auth/google/link');

            assert.equal(response.status, 401);
        });
    });
});
