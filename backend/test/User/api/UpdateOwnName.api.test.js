'use strict';

// WEB02 - "My details": the signed-in user changes their own name through
// PATCH /api/users/me (real application: CSRF, authentication, validation).
// The email identifies the account and is never changed here.

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const request = require('supertest');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { COOKIE_NAME } = require('../../../src/presentation/security/SessionManager');

const {
    PASSWORD,
    startFullApp,
    createLocalUser,
    cookieFrom
} = require('../../helpers/fullApp');

describe('WEB02 - a user changes their own name', () => {
    let server;
    let app;

    async function openSession(user) {
        const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
        assert.equal(login.status, 200, JSON.stringify(login.body));

        const cookie = cookieFrom(login, COOKIE_NAME);
        const csrf = await request(app).get('/api/auth/csrf').set('Cookie', cookie);

        return { cookie, csrfToken: csrf.body.csrfToken };
    }

    const rename = (session, body) =>
        request(app)
            .patch('/api/users/me')
            .set('Cookie', session.cookie)
            .set('X-CSRF-Token', session.csrfToken)
            .send(body);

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

    test('the name changes, trimmed, and the session shows it', async () => {
        const user = await createLocalUser({ name: 'Ana Test' });
        const session = await openSession(user);

        const response = await rename(session, { name: '  Ana Maria Test  ' });

        assert.equal(response.status, 200, JSON.stringify(response.body));
        assert.equal(response.body.name, 'Ana Maria Test');
        assert.equal(response.body.email, user.email);

        const me = await request(app).get('/api/users/me').set('Cookie', session.cookie);
        assert.equal(me.body.name, 'Ana Maria Test');
    });

    test('an empty name is refused and the stored name stays', async () => {
        const user = await createLocalUser({ name: 'Ana Test' });
        const session = await openSession(user);

        const response = await rename(session, { name: '   ' });

        assert.equal(response.status, 400);
        assert.equal((await UserModel.findById(user._id).lean()).name, 'Ana Test');
    });

    test('the email cannot be changed through this request', async () => {
        const user = await createLocalUser({ name: 'Ana Test' });
        const session = await openSession(user);

        const response = await rename(session, { name: 'Ana', email: 'other@example.com' });

        assert.equal(response.status, 400);
        assert.equal((await UserModel.findById(user._id).lean()).email, user.email);
    });

    test('a request without a session or without the CSRF token is refused', async () => {
        const user = await createLocalUser({ name: 'Ana Test' });
        const session = await openSession(user);

        const anonymous = await request(app).patch('/api/users/me').send({ name: 'Intruder' });
        const withoutCsrf = await request(app).patch('/api/users/me').set('Cookie', session.cookie).send({ name: 'Intruder' });

        assert.equal(anonymous.status, 401);
        assert.equal(withoutCsrf.status, 403);
        assert.equal((await UserModel.findById(user._id).lean()).name, 'Ana Test');
    });
});
