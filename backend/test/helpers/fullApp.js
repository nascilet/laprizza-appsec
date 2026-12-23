'use strict';

// The real application (composition root + every route and middleware) on an
// in-memory MongoDB replica set, for end-to-end HTTP tests of cross-cutting
// concerns such as sessions (AA04), external login (AA02) and the SPA API
// contract (WEB01).

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { asValue } = require('awilix');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { buildContainer } = require('../../src/main/container');
const createApp = require('../../src/main/app');
const UserModel = require('../../src/infrastructure/database/models/UserModel');

const TEST_ENV = Object.freeze({
    JWT_SECRET: 'full-app-test-secret',
    FRONTEND_URL: 'http://localhost:4200',
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    SMTP_USER: 'test-user',
    SMTP_PASS: 'test-password',
    EMAIL_FROM: 'LaPrizza <test@example.com>',
    GOOGLE_CLIENT_ID: 'laprizza-test-client',
    GOOGLE_CLIENT_SECRET: 'laprizza-test-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback'
});

const PASSWORD = 'Forno a lenha 2026';

// overrides: { registrationName: value } replaces a registered dependency
// (for example a fake email sender) before anything is resolved.
async function startFullApp({ env = {}, overrides = {} } = {}) {
    const previousEnv = {};

    for (const [key, value] of Object.entries({ ...TEST_ENV, ...env })) {
        previousEnv[key] = process.env[key];
        process.env[key] = value;
    }

    const replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        instanceOpts: [{ launchTimeout: 60000 }]
    });

    await mongoose.connect(replSet.getUri());
    await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));

    const container = buildContainer();

    for (const [name, value] of Object.entries(overrides)) {
        container.register(name, asValue(value));
    }

    const app = createApp(container);

    async function stop() {
        await mongoose.disconnect();
        await replSet.stop();

        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }

    async function clearDatabase() {
        await Promise.all(Object.values(mongoose.models).map(model => model.deleteMany({})));
    }

    return { app, container, stop, clearDatabase };
}

// Local account that can log in with PASSWORD.
function createLocalUser(overrides = {}) {
    return UserModel.create({
            _id: require('node:crypto').randomUUID(),
        name: 'Session User',
        email: `user-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
        passwordHash: bcrypt.hashSync(PASSWORD, 4),
        roles: ['Customer'],
        active: true,
        activatedAt: new Date(),
        ...overrides
    });
}

// "name=value" of a cookie in a Set-Cookie response header, or null.
function cookieFrom(response, name) {
    const header = (response.headers['set-cookie'] || [])
        .find(cookie => cookie.startsWith(`${name}=`));

    return header ? header.split(';')[0] : null;
}

function setCookieHeader(response, name) {
    return (response.headers['set-cookie'] || [])
        .find(cookie => cookie.startsWith(`${name}=`)) || null;
}

module.exports = {
    PASSWORD,
    startFullApp,
    createLocalUser,
    cookieFrom,
    setCookieHeader
};
