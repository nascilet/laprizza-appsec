'use strict';

// GoogleAuthController wired with the real Application services and MongoDB
// repositories, and a fake identity provider (no network access).

const GoogleAuthController = require('../../src/presentation/controllers/GoogleAuthController');
const ExternalAuthenticationCookies = require('../../src/presentation/security/ExternalAuthenticationCookies');

const BeginExternalAuthenticationService = require('../../src/application/externalIdentity/BeginExternalAuthenticationService');
const CompleteExternalAuthenticationService = require('../../src/application/externalIdentity/CompleteExternalAuthenticationService');
const LoginWithExternalIdentityService = require('../../src/application/externalIdentity/LoginWithExternalIdentityService');
const RegisterExternalCustomerService = require('../../src/application/externalIdentity/RegisterExternalCustomerService');
const GetExternalIdentityLinkStatusService = require('../../src/application/externalIdentity/GetExternalIdentityLinkStatusService');
const StartExternalIdentityLinkService = require('../../src/application/externalIdentity/StartExternalIdentityLinkService');
const LinkExternalIdentityService = require('../../src/application/externalIdentity/LinkExternalIdentityService');
const GetAuthenticatedUserService = require('../../src/application/user/GetAuthenticatedUserService');

const MongoUserRepository = require('../../src/infrastructure/database/repositories/MongoUserRepository');
const MongoCustomerRepository = require('../../src/infrastructure/database/repositories/MongoCustomerRepository');
const MongoExternalIdentityRepository = require('../../src/infrastructure/database/repositories/MongoExternalIdentityRepository');

const MongoCustomerNumberGenerator = require('../../src/infrastructure/database/adapters/MongoCustomerNumberGenerator');
const { createSecurity } = require('./security');
const { FakeTransactionManager, UuidIdGenerator } = require('./ports');

class FakeExternalIdentityProvider {
    get name() {
        return 'google';
    }

    async createAuthorizationRequest() {
        return {
            authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test',
            state: 'test-state',
            nonce: 'test-nonce',
            codeVerifier: 'test-verifier'
        };
    }

    async completeAuthorization() {
        throw new Error('Not used in these tests.');
    }
}

function createGoogleAuthController({
    activateExternalAccountService = {},
    transactionManager = new FakeTransactionManager()
} = {}) {
    const externalIdentityProvider = new FakeExternalIdentityProvider();
    const userRepository = new MongoUserRepository();
    const externalIdentityRepository = new MongoExternalIdentityRepository();
    const dependencies = { userRepository, externalIdentityRepository, externalIdentityProvider };

    return new GoogleAuthController({
        beginExternalAuthenticationService: new BeginExternalAuthenticationService(externalIdentityProvider),
        completeExternalAuthenticationService: new CompleteExternalAuthenticationService(externalIdentityProvider),
        loginWithExternalIdentityService: new LoginWithExternalIdentityService(dependencies),
        registerExternalCustomerService: new RegisterExternalCustomerService({
            ...dependencies,
            customerRepository: new MongoCustomerRepository(),
            idGenerator: new UuidIdGenerator(),
            customerNumberGenerator: new MongoCustomerNumberGenerator(),
            transactionManager
        }),
        getExternalIdentityLinkStatusService: new GetExternalIdentityLinkStatusService(dependencies),
        startExternalIdentityLinkService: new StartExternalIdentityLinkService(dependencies),
        linkExternalIdentityService: new LinkExternalIdentityService(dependencies),
        activateExternalAccountService,
        getAuthenticatedUserService: new GetAuthenticatedUserService(userRepository),
        sessionManager: createSecurity().sessionManager,
        externalAuthenticationCookies: new ExternalAuthenticationCookies()
    });
}

function pendingRegistrationCookie(identity) {
    let cookie;

    new ExternalAuthenticationCookies().savePendingRegistration(
        { cookie: (name, value) => { cookie = `${name}=${value}`; } },
        identity
    );

    return cookie;
}

module.exports = {
    createGoogleAuthController,
    pendingRegistrationCookie,
    FakeExternalIdentityProvider
};
