const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');

const {
    BcryptPasswordHasher,
    UuidIdGenerator,
    MongoTransactionManager,
    EnvironmentApplicationSettings
} = require('../../helpers/ports');

const express = require('express');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const LoginAttemptModel = require('../../../src/infrastructure/database/models/LoginAttemptModel');
const PasswordResetTokenModel = require('../../../src/infrastructure/database/models/PasswordResetTokenModel');

const MongoUserRepository = require('../../../src/infrastructure/database/repositories/MongoUserRepository');
const MongoLoginAttemptRepository = require('../../../src/infrastructure/database/repositories/MongoLoginAttemptRepository');
const MongoPasswordResetTokenRepository = require('../../../src/infrastructure/database/repositories/MongoPasswordResetTokenRepository');

const LoginUserService = require('../../../src/application/user/LoginUserService');
const RequestPasswordResetService = require('../../../src/application/passwordReset/RequestPasswordResetService');
const ResetPasswordService = require('../../../src/application/passwordReset/ResetPasswordService');

const UserController = require('../../../src/presentation/controllers/UserController');
const PasswordResetController = require('../../../src/presentation/controllers/PasswordResetController');
const createUserRoutes = require('../../../src/presentation/routes/user.routes');
const createPasswordResetRoutes = require('../../../src/presentation/routes/passwordReset.routes');
const errorHandler = require('../../../src/presentation/middleware/error.middleware');

const { ROLES } = require('../../../src/domain/user/Role');
const { MAX_FAILED_ATTEMPTS } = require('../../../src/domain/user/LoginThrottlePolicy');

const PASSWORD = 'Forno a lenha 2026';
const NEW_PASSWORD = 'Massa fina e estaladiça';

describe('AA01 - Local authentication API', () => {
    let replSet;
    let app;
    let sentEmails;
    const originalEnv = {};

    const createUser = (email, overrides = {}) =>
        UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email,
            passwordHash: bcrypt.hashSync(PASSWORD, 4),
            roles: [ROLES.CUSTOMER],
            active: true,
            activatedAt: new Date(),
            ...overrides
        });

    const login = (email, password) =>
        request(app)
            .post('/api/auth/login')
            .send({ email, password });

    const askForRecovery = email =>
        request(app)
            .post('/api/auth/password-recovery')
            .send({ email });

    const resetPassword = (token, newPassword) =>
        request(app)
            .post('/api/auth/password-reset')
            .send({ token, newPassword });

    const tokenFromLastEmail = () => {
        const { resetUrl } = sentEmails[sentEmails.length - 1];
        return new URL(resetUrl).searchParams.get('token');
    };

    before(async () => {
        for (const key of ['JWT_SECRET', 'FRONTEND_URL', 'PASSWORD_RESET_EXPIRY_MINUTES']) {
            originalEnv[key] = process.env[key];
        }

        process.env.JWT_SECRET = 'aa01-api-test-secret';
        process.env.FRONTEND_URL = 'http://localhost:4200/';
        delete process.env.PASSWORD_RESET_EXPIRY_MINUTES;

        replSet = await MongoMemoryReplSet.create({
            replSet: { count: 1 },
            instanceOpts: [{ launchTimeout: 60000 }]
        });
        await mongoose.connect(replSet.getUri());

        await Promise.all([
            UserModel.syncIndexes(),
            LoginAttemptModel.syncIndexes(),
            PasswordResetTokenModel.syncIndexes()
        ]);

        const userRepository = new MongoUserRepository();
        const loginAttemptRepository = new MongoLoginAttemptRepository();
        const passwordResetTokenRepository = new MongoPasswordResetTokenRepository();

        const emailService = {
            sendPasswordResetLink: async message => {
                sentEmails.push(message);
                return { accepted: [message.email] };
            }
        };

        const security = createSecurity();

        const userController = new UserController({
            sessionManager: security.sessionManager,
            loginUserService: new LoginUserService({
                userRepository,
                loginAttemptRepository,
                passwordHasher: new BcryptPasswordHasher()
            })
        });

        const passwordResetController = new PasswordResetController({
            requestPasswordResetService: new RequestPasswordResetService({
                userRepository,
                passwordResetTokenRepository,
                passwordResetEmailService: emailService,
                idGenerator: new UuidIdGenerator(),
                transactionManager: new MongoTransactionManager(),
                applicationSettings: new EnvironmentApplicationSettings()
            }),
            resetPasswordService: new ResetPasswordService({
                userRepository,
                passwordResetTokenRepository,
                loginAttemptRepository,
                passwordHasher: new BcryptPasswordHasher(),
                transactionManager: new MongoTransactionManager()
            })
        });

        app = express();
        app.use(express.json());
        app.use('/api', security.csrfMiddleware.protect);
        app.use('/api', createUserRoutes(userController, security.routeGuards));
        app.use('/api', createPasswordResetRoutes(passwordResetController));
        app.use(errorHandler);
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (replSet) {
            await replSet.stop();
        }

        for (const [key, value] of Object.entries(originalEnv)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    });

    beforeEach(async () => {
        sentEmails = [];

        await Promise.all([
            UserModel.deleteMany({}),
            LoginAttemptModel.deleteMany({}),
            PasswordResetTokenModel.deleteMany({})
        ]);
    });

    describe('Login with repeated failures', () => {
        test('the same 401 message for a wrong password and an unknown email', async () => {
            await createUser('rita@example.com');

            const wrongPassword = await login('rita@example.com', 'errada-123');
            const unknownEmail = await login('ninguem@example.com', 'errada-123');

            assert.equal(wrongPassword.status, 401);
            assert.equal(unknownEmail.status, 401);
            assert.deepEqual(wrongPassword.body, unknownEmail.body);
        });

        test('blocks the email with 429 and Retry-After after repeated failures', async () => {
            await createUser('rita@example.com');

            for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
                const response = await login('rita@example.com', 'errada-123');
                assert.equal(response.status, 401);
            }

            const blocked = await login('rita@example.com', PASSWORD);

            assert.equal(blocked.status, 429);
            assert.match(blocked.body.message, /Demasiadas tentativas/);
            assert.ok(Number(blocked.headers['retry-after']) > 0);
            assert.equal(blocked.headers['set-cookie'], undefined);
        });

        test('also blocks an email that does not exist, with the same response', async () => {
            await createUser('rita@example.com');

            for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
                await login('rita@example.com', 'errada-123');
                await login('ninguem@example.com', 'errada-123');
            }

            const existing = await login('rita@example.com', 'errada-123');
            const unknown = await login('ninguem@example.com', 'errada-123');

            assert.equal(existing.status, 429);
            assert.equal(unknown.status, 429);
            assert.deepEqual(existing.body, unknown.body);
        });

        test('counts parallel failures without losing any', async () => {
            await createUser('rita@example.com');

            await Promise.all(
                Array.from({ length: MAX_FAILED_ATTEMPTS - 1 }, () =>
                    login('rita@example.com', 'errada-123')
                )
            );

            const attempt = await LoginAttemptModel
                .findOne({ identifier: 'rita@example.com' })
                .lean();

            assert.equal(attempt.failedCount, MAX_FAILED_ATTEMPTS - 1);
        });

        test('a successful login clears the failures and opens a session', async () => {
            await createUser('rita@example.com');
            await login('rita@example.com', 'errada-123');

            const response = await login('rita@example.com', PASSWORD);

            assert.equal(response.status, 200);
            assert.ok(response.headers['set-cookie']);
            assert.equal(
                await LoginAttemptModel.countDocuments({ identifier: 'rita@example.com' }),
                0
            );
        });
    });

    describe('Password recovery request', () => {
        test('always answers 202 with the same message', async () => {
            await createUser('rita@example.com');
            await createUser('inativa@example.com', { active: false, activatedAt: null });

            const existing = await askForRecovery('rita@example.com');
            const unknown = await askForRecovery('ninguem@example.com');
            const inactive = await askForRecovery('inativa@example.com');

            for (const response of [existing, unknown, inactive]) {
                assert.equal(response.status, 202);
                assert.deepEqual(response.body, existing.body);
            }
        });

        test('only sends the link to an active local account', async () => {
            await createUser('rita@example.com');
            await createUser('inativa@example.com', { active: false, activatedAt: null });

            await askForRecovery('ninguem@example.com');
            await askForRecovery('inativa@example.com');
            assert.equal(sentEmails.length, 0);

            await askForRecovery(' RITA@example.com ');
            assert.equal(sentEmails.length, 1);
            assert.equal(sentEmails[0].email, 'rita@example.com');
            assert.match(
                sentEmails[0].resetUrl,
                /^http:\/\/localhost:4200\/reset-password\?token=[a-f0-9]{64}$/
            );
        });

        test('stores only the token hash, with a 30 minute validity', async () => {
            await createUser('rita@example.com');
            const before = Date.now();

            await askForRecovery('rita@example.com');

            const token = tokenFromLastEmail();
            const stored = await PasswordResetTokenModel.findOne().lean();

            assert.notEqual(stored.tokenHash, token);
            assert.equal(JSON.stringify(stored).includes(token), false);

            const validity = stored.expiresAt.getTime() - before;
            assert.ok(validity > 29 * 60 * 1000 && validity <= 30 * 60 * 1000 + 5000);
        });

        test('does not send another email within the cooldown period', async () => {
            await createUser('rita@example.com');

            await askForRecovery('rita@example.com');
            await askForRecovery('rita@example.com');

            assert.equal(sentEmails.length, 1);
        });

        test('a new link cancels the previous one', async () => {
            await createUser('rita@example.com');

            await askForRecovery('rita@example.com');
            const firstToken = tokenFromLastEmail();

            // createdAt is immutable in Mongoose, so the native driver moves it back.
            await PasswordResetTokenModel.collection.updateMany(
                {},
                { $set: { createdAt: new Date(Date.now() - 5 * 60 * 1000) } }
            );

            await askForRecovery('rita@example.com');
            assert.equal(sentEmails.length, 2);

            const response = await resetPassword(firstToken, NEW_PASSWORD);
            assert.equal(response.status, 400);
        });

        test('rejects an invalid email with 400', async () => {
            const response = await askForRecovery('isto-nao-e-um-email');

            assert.equal(response.status, 400);
        });
    });

    describe('Password reset', () => {
        test('sets the new password; the old one stops working', async () => {
            await createUser('rita@example.com');
            await askForRecovery('rita@example.com');

            const response = await resetPassword(tokenFromLastEmail(), NEW_PASSWORD);

            assert.equal(response.status, 200);
            assert.equal((await login('rita@example.com', PASSWORD)).status, 401);
            assert.equal((await login('rita@example.com', NEW_PASSWORD)).status, 200);

            const user = await UserModel.findOne({ email: 'rita@example.com' })
                .select('+passwordHash')
                .lean();

            assert.notEqual(user.passwordHash, NEW_PASSWORD);
            assert.ok(user.passwordHash.startsWith('$2'));
        });

        test('the link can be used only once', async () => {
            await createUser('rita@example.com');
            await askForRecovery('rita@example.com');
            const token = tokenFromLastEmail();

            assert.equal((await resetPassword(token, NEW_PASSWORD)).status, 200);

            const reused = await resetPassword(token, 'Outra password segura');

            assert.equal(reused.status, 400);
            assert.match(reused.body.message, /inválido, já foi usado ou expirou/);
        });

        test('only one of two simultaneous uses of the same link succeeds', async () => {
            await createUser('rita@example.com');
            await askForRecovery('rita@example.com');
            const token = tokenFromLastEmail();

            const responses = await Promise.all([
                resetPassword(token, NEW_PASSWORD),
                resetPassword(token, 'Outra password segura')
            ]);

            const statuses = responses.map(response => response.status).sort();
            assert.equal(statuses[0], 200);
            assert.notEqual(statuses[1], 200);
        });

        test('rejects an expired link', async () => {
            await createUser('rita@example.com');
            await askForRecovery('rita@example.com');

            await PasswordResetTokenModel.updateMany(
                {},
                { $set: { expiresAt: new Date(Date.now() - 1000) } }
            );

            const response = await resetPassword(tokenFromLastEmail(), NEW_PASSWORD);

            assert.equal(response.status, 400);
        });

        test('rejects an unknown or malformed token', async () => {
            const unknown = await resetPassword('a'.repeat(64), NEW_PASSWORD);
            const malformed = await resetPassword('abc', NEW_PASSWORD);

            assert.equal(unknown.status, 400);
            assert.equal(malformed.status, 400);
        });

        test('rejects a password that breaks the rules and keeps the link valid', async () => {
            await createUser('rita@example.com');
            await askForRecovery('rita@example.com');
            const token = tokenFromLastEmail();

            const onlySpaces = await resetPassword(token, '          ');
            const sameAsEmail = await resetPassword(token, 'rita@example.com');

            assert.equal(onlySpaces.status, 400);
            assert.match(onlySpaces.body.message, /apenas por espaços/);
            assert.equal(sameAsEmail.status, 400);
            assert.match(sameAsEmail.body.message, /igual ao email/);

            assert.equal((await resetPassword(token, NEW_PASSWORD)).status, 200);
        });

        test('rejects the link if the account was deactivated meanwhile', async () => {
            await createUser('rita@example.com');
            await askForRecovery('rita@example.com');

            await UserModel.updateOne(
                { email: 'rita@example.com' },
                { $set: { active: false } }
            );

            const response = await resetPassword(tokenFromLastEmail(), NEW_PASSWORD);

            assert.equal(response.status, 400);
        });

        test('unblocks the login of the account', async () => {
            await createUser('rita@example.com');

            for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
                await login('rita@example.com', 'errada-123');
            }
            assert.equal((await login('rita@example.com', PASSWORD)).status, 429);

            await askForRecovery('rita@example.com');
            await resetPassword(tokenFromLastEmail(), NEW_PASSWORD);

            assert.equal((await login('rita@example.com', NEW_PASSWORD)).status, 200);
        });
    });
});