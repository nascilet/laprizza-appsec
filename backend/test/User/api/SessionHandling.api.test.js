'use strict';

// AA04 - Secure Session Handling, exercised through the real application
// (composition root, CSRF middleware, authentication middleware and routes).

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const request = require('supertest');
const jwt = require('jsonwebtoken');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const RevokedTokenModel = require('../../../src/infrastructure/database/models/RevokedTokenModel');
const SecurityEventModel = require('../../../src/infrastructure/database/models/SecurityEventModel');
const { COOKIE_NAME } = require('../../../src/presentation/security/SessionManager');
const { ROLES } = require('../../../src/domain/user/Role');

const {
    PASSWORD,
    startFullApp,
    createLocalUser,
    cookieFrom,
    setCookieHeader
} = require('../../helpers/fullApp');

const SESSION_SECONDS = 60 * 60;

describe('AA04 - Secure session handling (real application)', () => {
    let server;
    let app;

    const login = (email, password = PASSWORD) =>
        request(app).post('/api/auth/login').send({ email, password });

    // Logs in and returns { cookie, token, payload, csrfToken }.
    async function openSession(user) {
        const response = await login(user.email);
        assert.equal(response.status, 200, JSON.stringify(response.body));

        const cookie = cookieFrom(response, COOKIE_NAME);
        const token = cookie.slice(COOKIE_NAME.length + 1);

        const csrf = await request(app).get('/api/auth/csrf').set('Cookie', cookie);
        assert.equal(csrf.status, 200);

        return { cookie, token, payload: jwt.decode(token), csrfToken: csrf.body.csrfToken };
    }

    const sign = (payload, options = {}, secret = process.env.JWT_SECRET) =>
        jwt.sign(payload, secret, {
            expiresIn: SESSION_SECONDS,
            jwtid: crypto.randomUUID(),
            algorithm: 'HS256',
            ...options
        });

    const me = cookie => request(app).get('/api/users/me').set('Cookie', cookie);

    before(async () => {
        server = await startFullApp();
        app = server.app;
    }, { timeout: 120000 });

    after(async () => {
        await server?.stop();
    });

    beforeEach(async () => {
        await server.clearDatabase();
    });

    describe('session creation', () => {
        test('a successful local login sets an HttpOnly, SameSite=Lax session cookie valid for one hour', async () => {
            const user = await createLocalUser();

            const response = await login(user.email);

            assert.equal(response.status, 200);

            const header = setCookieHeader(response, COOKIE_NAME);
            assert.ok(header, 'the login must set the session cookie');
            assert.match(header, /;\s*HttpOnly/i);
            assert.match(header, /;\s*SameSite=Lax/i);
            assert.match(header, /;\s*Path=\//i);
            assert.match(header, new RegExp(`;\\s*Max-Age=${SESSION_SECONDS}`, 'i'));
        });

        test('the cookie is not Secure in development but is Secure in production', async () => {
            const user = await createLocalUser();

            const development = await login(user.email);
            assert.doesNotMatch(setCookieHeader(development, COOKIE_NAME), /;\s*Secure/i);

            const previous = process.env.NODE_ENV;
            const previousSecret = process.env.JWT_SECRET;
            process.env.NODE_ENV = 'production';
            // SEC-03: production refuses a short session secret.
            process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

            try {
                const production = await login(user.email);
                assert.equal(production.status, 200);
                assert.match(setCookieHeader(production, COOKIE_NAME), /;\s*Secure/i);
            } finally {
                process.env.JWT_SECRET = previousSecret;

                if (previous === undefined) {
                    delete process.env.NODE_ENV;
                } else {
                    process.env.NODE_ENV = previous;
                }
            }
        });

        test('the session token is an HS256 JWT with subject, unique jti and a one-hour expiration', async () => {
            const user = await createLocalUser();

            const { token, payload } = await openSession(user);
            const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());

            assert.equal(header.alg, 'HS256');
            assert.equal(payload.sub, String(user._id));
            assert.match(payload.jti, /^[0-9a-f-]{36}$/);
            assert.equal(payload.exp - payload.iat, SESSION_SECONDS);
        });

        test('the token is never returned in the response body (only in the HttpOnly cookie)', async () => {
            const user = await createLocalUser();

            const response = await login(user.email);
            const token = cookieFrom(response, COOKIE_NAME).split('=')[1];

            assert.deepEqual(Object.keys(response.body).sort(), ['id', 'roles']);
            assert.ok(!JSON.stringify(response.body).includes(token));
        });

        test('each login creates a new session with a different jti', async () => {
            const user = await createLocalUser();

            const first = await openSession(user);
            await request(app)
                .post('/api/auth/logout')
                .set('Cookie', first.cookie)
                .set('X-CSRF-Token', first.csrfToken);

            const second = await openSession(user);

            assert.notEqual(first.payload.jti, second.payload.jti);
        });

        test('logging in again while a valid session exists is refused', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            const response = await request(app)
                .post('/api/auth/login')
                .set('Cookie', cookie)
                .send({ email: user.email, password: PASSWORD });

            assert.equal(response.status, 409);
        });
    });

    describe('session validation', () => {
        test('a valid session gives access to protected operations and survives repeated requests (SPA navigation and refresh)', async () => {
            const user = await createLocalUser({ roles: [ROLES.CUSTOMER] });
            const { cookie } = await openSession(user);

            for (let i = 0; i < 3; i += 1) {
                const response = await me(cookie);
                assert.equal(response.status, 200);
                assert.equal(response.body.id, String(user._id));
            }
        });

        test('rejects requests without a session', async () => {
            const response = await request(app).get('/api/users/me');

            assert.equal(response.status, 401);
        });

        // Each token belongs to a real, active user, so only the tested defect
        // can cause the rejection.
        const invalidTokens = {
            'an invalid signature': sub => sign({ sub }, {}, 'another-secret'),
            'an expired token': sub => sign({ sub }, { expiresIn: -10 }),
            'a malformed token': () => 'not.a.jwt',
            'a token without jti': sub => jwt.sign({ sub }, process.env.JWT_SECRET, { expiresIn: 60 }),
            'a token without expiration': sub =>
                jwt.sign({ sub }, process.env.JWT_SECRET, { jwtid: crypto.randomUUID() }),
            'an unsupported algorithm (HS512)': sub => sign({ sub }, { algorithm: 'HS512' }),
            'an unsigned token (alg none)': sub => {
                const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
                const now = Math.floor(Date.now() / 1000);
                return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
                    sub,
                    jti: crypto.randomUUID(),
                    iat: now,
                    exp: now + 60
                })}.`;
            }
        };

        test('control: a correctly signed token for the same user is accepted', async () => {
            const user = await createLocalUser();

            const response = await me(`${COOKIE_NAME}=${sign({ sub: String(user._id) })}`);

            assert.equal(response.status, 200);
        });

        for (const [name, buildToken] of Object.entries(invalidTokens)) {
            test(`rejects ${name}`, async () => {
                const user = await createLocalUser();
                const token = buildToken(String(user._id));

                const response = await me(`${COOKIE_NAME}=${token}`);

                assert.equal(response.status, 401);
                assert.ok(!JSON.stringify(response.body).includes(token));
            });
        }

        test('rejects a valid token that belongs to a deleted user', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            await UserModel.deleteOne({ _id: user._id });

            assert.equal((await me(cookie)).status, 401);
        });

        test('rejects a valid token once the account is deactivated', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            await UserModel.updateOne({ _id: user._id }, { active: false, activatedAt: null });

            assert.equal((await me(cookie)).status, 401);
        });

        test('authorizes with the roles currently stored, not the roles in the token', async () => {
            const user = await createLocalUser({ roles: [ROLES.ADMINISTRATOR] });
            const { cookie } = await openSession(user);

            assert.equal((await request(app).get('/api/users').set('Cookie', cookie)).status, 200);

            await UserModel.updateOne({ _id: user._id }, { roles: [ROLES.CUSTOMER] });

            const response = await request(app).get('/api/users').set('Cookie', cookie);
            assert.equal(response.status, 403);
        });

        test('a session forged with administrator roles in the token does not grant them', async () => {
            const user = await createLocalUser({ roles: [ROLES.CUSTOMER] });
            const token = sign({ sub: String(user._id), roles: [ROLES.ADMINISTRATOR] });

            const response = await request(app)
                .get('/api/users')
                .set('Cookie', `${COOKIE_NAME}=${token}`);

            assert.equal(response.status, 403);
        });
    });

    describe('CSRF protection', () => {
        test('rejects a state-changing request without the CSRF token', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            const response = await request(app).post('/api/auth/logout').set('Cookie', cookie);

            assert.equal(response.status, 403);
            assert.equal((await me(cookie)).status, 200, 'the session must remain valid');
        });

        test('rejects an invalid CSRF token', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            const response = await request(app)
                .post('/api/auth/logout')
                .set('Cookie', cookie)
                .set('X-CSRF-Token', `${'a'.repeat(48)}.${'b'.repeat(64)}`);

            assert.equal(response.status, 403);
        });

        test('rejects a CSRF token issued for another session', async () => {
            const alice = await createLocalUser();
            const bob = await createLocalUser();

            const aliceSession = await openSession(alice);
            const bobSession = await openSession(bob);

            const response = await request(app)
                .post('/api/auth/logout')
                .set('Cookie', aliceSession.cookie)
                .set('X-CSRF-Token', bobSession.csrfToken);

            assert.equal(response.status, 403);
        });

        test('accepts the CSRF token bound to the session and it does not contain the session token', async () => {
            const user = await createLocalUser();
            const { cookie, token, csrfToken } = await openSession(user);

            assert.match(csrfToken, /^[a-f0-9]{48}\.[a-f0-9]{64}$/);
            assert.ok(!csrfToken.includes(token));

            const response = await request(app)
                .post('/api/auth/logout')
                .set('Cookie', cookie)
                .set('X-CSRF-Token', csrfToken);

            assert.equal(response.status, 200);
        });

        test('obtaining a CSRF token requires a valid session', async () => {
            assert.equal((await request(app).get('/api/auth/csrf')).status, 401);
        });

        test('the public exceptions are limited to their endpoints: other POSTs with a session still need the token', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            // Public login endpoint: no CSRF check (the controller answers 409).
            const loginAgain = await request(app)
                .post('/api/auth/login')
                .set('Cookie', cookie)
                .send({ email: user.email, password: PASSWORD });
            assert.equal(loginAgain.status, 409);

            // A neighbouring, non-public endpoint is still protected.
            const link = await request(app).post('/api/auth/google/link').set('Cookie', cookie);
            assert.equal(link.status, 403);
        });
    });

    describe('logout and revocation', () => {
        test('logout clears the cookie and records the jti in the revocation store until it expires', async () => {
            const user = await createLocalUser();
            const { cookie, payload, csrfToken } = await openSession(user);

            const response = await request(app)
                .post('/api/auth/logout')
                .set('Cookie', cookie)
                .set('X-CSRF-Token', csrfToken);

            assert.equal(response.status, 200);

            const cleared = setCookieHeader(response, COOKIE_NAME);
            assert.ok(cleared, 'the logout must clear the session cookie');
            assert.match(cleared, /Expires=Thu, 01 Jan 1970/i);

            const revoked = await RevokedTokenModel.findOne({ jti: payload.jti }).lean();
            assert.ok(revoked, 'the jti must be revoked');
            assert.equal(revoked.expiresAt.getTime(), payload.exp * 1000);
        });

        test('a revoked session cannot be reused before its original expiration', async () => {
            const user = await createLocalUser();
            const { cookie, csrfToken } = await openSession(user);

            await request(app)
                .post('/api/auth/logout')
                .set('Cookie', cookie)
                .set('X-CSRF-Token', csrfToken);

            assert.equal((await me(cookie)).status, 401);
            assert.equal((await request(app).get('/api/auth/csrf').set('Cookie', cookie)).status, 401);

            // A state-changing request with the old cookie and its old CSRF token.
            const stateChange = await request(app)
                .patch(`/api/users/${user._id}/status`)
                .set('Cookie', cookie)
                .set('X-CSRF-Token', csrfToken)
                .send({ active: false });
            assert.equal(stateChange.status, 401);
        });

        test('repeating the logout with the ended session is handled safely', async () => {
            const user = await createLocalUser();
            const { cookie, csrfToken } = await openSession(user);

            const logout = () => request(app)
                .post('/api/auth/logout')
                .set('Cookie', cookie)
                .set('X-CSRF-Token', csrfToken);

            assert.equal((await logout()).status, 200);

            const second = await logout();
            assert.equal(second.status, 401);
            assert.equal(await RevokedTokenModel.countDocuments(), 1);
        });

        test('protected responses are not cached by the browser, so going back after logout reveals nothing', async () => {
            const user = await createLocalUser();
            const { cookie } = await openSession(user);

            const response = await me(cookie);

            assert.equal(response.status, 200);
            assert.match(response.headers['cache-control'] || '', /no-store/);
        });
    });

    describe('information exposure', () => {
        test('rejections and security records never contain the session token', async () => {
            const user = await createLocalUser({ roles: [ROLES.CUSTOMER] });
            const { cookie, token } = await openSession(user);

            const forbidden = await request(app).get('/api/users').set('Cookie', cookie);
            const noCsrf = await request(app).post('/api/auth/logout').set('Cookie', cookie);

            assert.equal(forbidden.status, 403);
            assert.equal(noCsrf.status, 403);

            for (const response of [forbidden, noCsrf]) {
                assert.ok(!JSON.stringify(response.body).includes(token));
            }

            // The security events are written asynchronously.
            let events = [];
            for (let i = 0; i < 20 && events.length < 2; i += 1) {
                await new Promise(resolve => setTimeout(resolve, 25));
                events = await SecurityEventModel.find().lean();
            }

            assert.ok(events.length >= 2, 'the denied attempts must be recorded');

            const recorded = JSON.stringify(events);
            assert.ok(!recorded.includes(token));
            assert.ok(!recorded.includes(COOKIE_NAME));
        });

        test('the API never accepts the session token in the URL', async () => {
            const user = await createLocalUser();
            const { token } = await openSession(user);

            const response = await request(app).get(`/api/users/me?${COOKIE_NAME}=${token}&token=${token}`);

            assert.equal(response.status, 401);
        });

        test('the token is not readable by the SPA: no endpoint returns it', async () => {
            const user = await createLocalUser();
            const { cookie, token } = await openSession(user);

            const responses = await Promise.all([
                me(cookie),
                request(app).get('/api/auth/csrf').set('Cookie', cookie)
            ]);

            for (const response of responses) {
                assert.ok(!JSON.stringify(response.body).includes(token));
            }
        });
    });
});
