const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const { createGoogleAuthController, FakeExternalIdentityProvider } = require('../../helpers/googleAuth');

const {
    BcryptPasswordHasher,
    UuidIdGenerator,
    MongoTransactionManager,
    EnvironmentApplicationSettings
} = require('../../helpers/ports');
const MongoExternalIdentityRepository = require(
    '../../../src/infrastructure/database/repositories/MongoExternalIdentityRepository'
);
const crypto = require('node:crypto');

const bcrypt = require('bcryptjs');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const InvitationModel = require('../../../src/infrastructure/database/models/InvitationModel');
const ExternalIdentityModel = require(
    '../../../src/infrastructure/database/models/ExternalIdentityModel'
);
const MongoUserRepository = require(
    '../../../src/infrastructure/database/repositories/MongoUserRepository'
);
const MongoInvitationRepository = require(
    '../../../src/infrastructure/database/repositories/MongoInvitationRepository'
);
const CreateInvitationService = require(
    '../../../src/application/invitation/CreateInvitationService'
);
const InvitationEmailService = require(
    '../../../src/infrastructure/email/InvitationEmailService'
);
const AcceptInvitationService = require(
    '../../../src/application/invitation/AcceptInvitationService'
);
const ActivateExternalAccountService = require(
    '../../../src/application/invitation/ActivateExternalAccountService'
);
const createGoogleRoutes = require('../../../src/presentation/routes/google.routes');
const InvitationController = require(
    '../../../src/presentation/controllers/InvitationController'
);
const createInvitationRoutes = require('../../../src/presentation/routes/invitation.routes');
const errorHandler = require('../../../src/presentation/middleware/error.middleware');
const { ROLES } = require('../../../src/domain/user/Role');
const {
    INVITATION_STATUS,
    INVITATION_CREATOR_TYPE
} = require('../../../src/domain/invitation/Invitation');

// Invitation tokens are only delivered by email, so activation cannot be
// driven from Postman; these tests create the invitations directly.
describe('AA07 - Secure Account Activation', () => {
    const REGISTRATION_PASSWORD = 'Registration-Pass-2026';
    const NEW_PASSWORD = 'Activation-Pass-2026';

    let replSet;
    let app;
    let userRepository;
    let invitationRepository;
    let externalActivation;
    let originalFrontendUrl;

    const frontendOrigin = 'http://localhost:4200';
    const ISSUER = 'https://accounts.google.com';

    const hash = token =>
        crypto.createHash('sha256').update(token).digest('hex');

    const createAccount = async (overrides = {}) => UserModel.create({
            _id: require('node:crypto').randomUUID(),
        name: 'Invited User',
        email: `${crypto.randomUUID()}@example.com`,
        passwordHash: await bcrypt.hash(REGISTRATION_PASSWORD, 4),
        roles: [ROLES.CUSTOMER],
        active: false,
        ...overrides
    });

    const createInvitation = async (user, overrides = {}) => {
        const token = crypto.randomBytes(32).toString('hex');

        await InvitationModel.create({
            _id: require('node:crypto').randomUUID(),
            userId: user._id,
            email: user.email,
            tokenHash: hash(token),
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            status: INVITATION_STATUS.PENDING,
            createdByType: INVITATION_CREATOR_TYPE.SYSTEM,
            ...overrides
        });

        return token;
    };

    const accept = body =>
        request(app).post('/api/invitations/accept').send(body);

    const reload = async user => UserModel.findById(user._id).select('+passwordHash').lean();

    before(async () => {
        replSet = await MongoMemoryReplSet.create({
            replSet: { count: 1 },
            instanceOpts: [{ launchTimeout: 60000 }]
        });
        await mongoose.connect(replSet.getUri());

        originalFrontendUrl = process.env.FRONTEND_URL;
        process.env.FRONTEND_URL = frontendOrigin;

        userRepository = new MongoUserRepository();
        invitationRepository = new MongoInvitationRepository();

        const unused = { execute: async () => { throw new Error('not used'); } };

        app = express();
        app.use(express.json());
        app.use('/api/invitations', createInvitationRoutes(new InvitationController({
            createInvitationService: unused,
            listInvitationsService: unused,
            resendInvitationService: unused,
            revokeInvitationService: unused,
            acceptInvitationService: new AcceptInvitationService({
                invitationRepository,
                userRepository,
                passwordHasher: new BcryptPasswordHasher(),
                transactionManager: new MongoTransactionManager()
            })
        }), createSecurity().routeGuards));
        externalActivation = new ActivateExternalAccountService({
            invitationRepository,
            userRepository,
            externalIdentityRepository: new MongoExternalIdentityRepository(),
            externalIdentityProvider: new FakeExternalIdentityProvider(),
            transactionManager: new MongoTransactionManager()
        });

        app.use('/api', createGoogleRoutes(createGoogleAuthController({
            activateExternalAccountService: externalActivation
        })));
        app.use(errorHandler);
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (replSet) {
            await replSet.stop();
        }

        if (originalFrontendUrl === undefined) {
            delete process.env.FRONTEND_URL;
        } else {
            process.env.FRONTEND_URL = originalFrontendUrl;
        }
    });

    beforeEach(async () => {
        await Promise.all([
            UserModel.deleteMany({}),
            InvitationModel.deleteMany({}),
            ExternalIdentityModel.deleteMany({})
        ]);
    });

    describe('Local account', () => {
        test('activates with the invitation only, keeping the registration password and roles, without a session', async () => {
            const user = await createAccount({ roles: [ROLES.CUSTOMER] });
            const token = await createInvitation(user);

            const response = await accept({ token });

            assert.strictEqual(response.status, 200);
            assert.ok(
                !(response.headers['set-cookie'] || []).some(c => c.startsWith('laprizza_session=')),
                'activation must not issue a session'
            );

            const stored = await reload(user);
            assert.strictEqual(stored.active, true);
            assert.ok(stored.activatedAt instanceof Date);
            assert.deepStrictEqual(stored.roles, [ROLES.CUSTOMER]);
            assert.ok(await bcrypt.compare(REGISTRATION_PASSWORD, stored.passwordHash));

            const invitation = await InvitationModel.findOne({ tokenHash: hash(token) }).lean();
            assert.strictEqual(invitation.status, INVITATION_STATUS.USED);
        });

        test('establishes a new password at activation', async () => {
            const user = await createAccount();
            const token = await createInvitation(user);

            const response = await accept({ token, password: NEW_PASSWORD });

            assert.strictEqual(response.status, 200);

            const stored = await reload(user);
            assert.strictEqual(stored.active, true);
            assert.ok(await bcrypt.compare(NEW_PASSWORD, stored.passwordHash));
            assert.ok(!(await bcrypt.compare(REGISTRATION_PASSWORD, stored.passwordHash)));
            assert.ok(!JSON.stringify(response.body).includes(NEW_PASSWORD));
        });

        test('rejects a password that breaks the rules and leaves the invitation pending', async () => {
            const user = await createAccount();
            const token = await createInvitation(user);

            const response = await accept({ token, password: 'short' });

            assert.strictEqual(response.status, 400);
            assert.strictEqual((await reload(user)).active, false);

            const invitation = await InvitationModel.findOne({ tokenHash: hash(token) }).lean();
            assert.strictEqual(invitation.status, INVITATION_STATUS.PENDING);
        });

        test('activates only the roles already assigned to the account', async () => {
            const user = await createAccount({ roles: [ROLES.STAFF] });
            const token = await createInvitation(user);

            const response = await accept({ token, roles: [ROLES.ADMINISTRATOR] });

            assert.strictEqual(response.status, 400);

            const accepted = await accept({ token });
            assert.strictEqual(accepted.status, 200);
            assert.deepStrictEqual((await reload(user)).roles, [ROLES.STAFF]);
        });
    });

    describe('Invalid invitations never enable access', () => {
        test('malformed token: 400', async () => {
            const response = await accept({ token: 'not-a-token' });

            assert.strictEqual(response.status, 400);
        });

        test('unknown token: 404', async () => {
            const response = await accept({ token: crypto.randomBytes(32).toString('hex') });

            assert.strictEqual(response.status, 404);
        });

        for (const [label, overrides] of [
            ['already used', { status: INVITATION_STATUS.USED, usedAt: new Date() }],
            ['revoked', { status: INVITATION_STATUS.REVOKED, revokedAt: new Date() }]
        ]) {
            test(`${label} invitation: 409 and the account stays inactive`, async () => {
                const user = await createAccount();
                const token = await createInvitation(user, overrides);

                const response = await accept({ token });

                assert.strictEqual(response.status, 409);
                assert.strictEqual((await reload(user)).active, false);
            });
        }

        test('expired invitation: 409, marked as expired, account stays inactive', async () => {
            const user = await createAccount();
            const token = await createInvitation(user, {
                expiresAt: new Date(Date.now() - 1000),
                createdAt: new Date(Date.now() - 60 * 60 * 1000)
            });

            const response = await accept({ token });

            assert.strictEqual(response.status, 409);
            assert.strictEqual((await reload(user)).active, false);

            const invitation = await InvitationModel.findOne({ tokenHash: hash(token) }).lean();
            assert.strictEqual(invitation.status, INVITATION_STATUS.EXPIRED);
        });

        test('second use of the same invitation: 409', async () => {
            const user = await createAccount();
            const token = await createInvitation(user);

            assert.strictEqual((await accept({ token })).status, 200);
            assert.strictEqual((await accept({ token })).status, 409);
        });

        test('external account through the local endpoint: 409 and the account stays inactive', async () => {
            const user = await createAccount({ externalOnly: true, passwordHash: undefined });
            const token = await createInvitation(user);

            const response = await accept({ token });

            assert.strictEqual(response.status, 409);
            assert.match(response.body.message, /Google/);
            assert.strictEqual((await reload(user)).active, false);
        });
    });

    describe('Invitation email', () => {
        test('contains the activation link but never a password', async () => {
            const smtpKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'];
            const originalSmtp = Object.fromEntries(smtpKeys.map(key => [key, process.env[key]]));
            Object.assign(process.env, {
                SMTP_HOST: '127.0.0.1',
                SMTP_PORT: '2525',
                SMTP_USER: 'test',
                SMTP_PASS: 'test',
                EMAIL_FROM: 'laprizza@example.com'
            });

            try {
                const sent = [];
                const emailService = new InvitationEmailService();
                emailService.transporter = { sendMail: async mail => { sent.push(mail); return { messageId: 'test-message' }; } };

                const user = await createAccount();
                const service = new CreateInvitationService({
                    userRepository,
                    invitationRepository,
                    invitationEmailService: emailService,
                    idGenerator: new UuidIdGenerator(),
                    transactionManager: new MongoTransactionManager(),
                    applicationSettings: new EnvironmentApplicationSettings()
                });

                const result = await service.createForUser(await userRepository.findById(user._id.toString()));

                assert.strictEqual(result.emailSent, true);
                assert.strictEqual(sent.length, 1);

                const content = JSON.stringify(sent[0]);
                assert.match(content, /activate-account\?token=[a-f0-9]{64}/);
                assert.ok(!content.includes(REGISTRATION_PASSWORD), 'password sent by email');
                assert.ok(!/password|palavra-passe/i.test(content), 'email mentions a password');
            } finally {
                for (const [key, value] of Object.entries(originalSmtp)) {
                    if (value === undefined) {
                        delete process.env[key];
                    } else {
                        process.env[key] = value;
                    }
                }
            }
        });
    });

    describe('External (Google) account', () => {
        const createExternalAccount = async () => {
            const user = await createAccount({ externalOnly: true, passwordHash: undefined });
            const subject = crypto.randomUUID();

            await ExternalIdentityModel.create({
                userId: user._id,
                issuer: ISSUER,
                subject,
                provider: 'google'
            });

            return { user, identity: { issuer: ISSUER, subject, email: user.email } };
        };

        const startActivation = (body, origin = frontendOrigin) =>
            request(app)
                .post('/api/auth/google/activation')
                .set('Origin', origin)
                .send(body);

        test('activates only after the invited Google identity is confirmed', async () => {
            const { user, identity } = await createExternalAccount();
            const token = await createInvitation(user);

            const tokenHash = await externalActivation.prepare(token);
            assert.strictEqual((await reload(user)).active, false, 'prepare must not activate');

            await externalActivation.complete(tokenHash, identity);

            const stored = await reload(user);
            assert.strictEqual(stored.active, true);
            assert.deepStrictEqual(stored.roles, [ROLES.CUSTOMER]);

            const invitation = await InvitationModel.findOne({ tokenHash }).lean();
            assert.strictEqual(invitation.status, INVITATION_STATUS.USED);
        });

        for (const [label, change] of [
            ['another Google account', identity => ({ ...identity, subject: crypto.randomUUID() })],
            ['another issuer', identity => ({ ...identity, issuer: 'https://evil.example.com' })],
            ['the same account with another email', identity => ({ ...identity, email: 'someone.else@example.com' })]
        ]) {
            test(`rejects ${label}: account inactive, invitation still pending`, async () => {
                const { user, identity } = await createExternalAccount();
                const token = await createInvitation(user);
                const tokenHash = await externalActivation.prepare(token);

                await assert.rejects(
                    externalActivation.complete(tokenHash, change(identity)),
                    error => error.reason === 'identity_mismatch'
                );

                assert.strictEqual((await reload(user)).active, false);

                const invitation = await InvitationModel.findOne({ tokenHash }).lean();
                assert.strictEqual(invitation.status, INVITATION_STATUS.PENDING);
            });
        }

        test('start of the Google activation rejects a local account with 409', async () => {
            const user = await createAccount();
            const token = await createInvitation(user);

            const response = await startActivation({ token });

            assert.strictEqual(response.status, 409);
            assert.strictEqual((await reload(user)).active, false);
        });

        test('start of the Google activation rejects malformed (400) and unknown (404) tokens', async () => {
            assert.strictEqual((await startActivation({ token: 'bad' })).status, 400);
            assert.strictEqual(
                (await startActivation({ token: crypto.randomBytes(32).toString('hex') })).status,
                404
            );
        });

        test('start of the Google activation rejects another origin with 403', async () => {
            const { user } = await createExternalAccount();
            const token = await createInvitation(user);

            const response = await startActivation({ token }, 'https://evil.example.com');

            assert.strictEqual(response.status, 403);
        });
    });
});
