'use strict';

// Real HTTP security components (session, CSRF, authentication, and
// authorization) wired with the MongoDB adapters, as in production.

const SessionManager = require('../../src/presentation/security/SessionManager');
const SecurityEventRecorder = require('../../src/presentation/security/SecurityEventRecorder');
const RouteGuards = require('../../src/presentation/security/RouteGuards');
const AuthenticationMiddleware = require('../../src/presentation/middleware/AuthenticationMiddleware');
const AuthorizationMiddleware = require('../../src/presentation/middleware/AuthorizationMiddleware');
const CsrfMiddleware = require('../../src/presentation/middleware/CsrfMiddleware');

const SessionRevocationService = require('../../src/application/session/SessionRevocationService');
const RecordSecurityEventService = require('../../src/application/security/RecordSecurityEventService');
const GetAuthenticatedUserService = require('../../src/application/user/GetAuthenticatedUserService');

const MongoRevokedSessionRepository = require('../../src/infrastructure/database/repositories/MongoRevokedSessionRepository');
const MongoSecurityEventRepository = require('../../src/infrastructure/database/repositories/MongoSecurityEventRepository');
const MongoUserRepository = require('../../src/infrastructure/database/repositories/MongoUserRepository');

function createSecurity() {
    const sessionManager = new SessionManager({
        sessionRevocationService: new SessionRevocationService(
            new MongoRevokedSessionRepository()
        )
    });

    const securityEventRecorder = new SecurityEventRecorder({
        recordSecurityEventService: new RecordSecurityEventService(
            new MongoSecurityEventRepository()
        )
    });

    const authenticationMiddleware = new AuthenticationMiddleware({
        sessionManager,
        getAuthenticatedUserService: new GetAuthenticatedUserService(
            new MongoUserRepository()
        ),
        securityEventRecorder
    });

    const authorizationMiddleware = new AuthorizationMiddleware({ securityEventRecorder });

    return {
        sessionManager,
        securityEventRecorder,
        authenticationMiddleware,
        authorizationMiddleware,
        csrfMiddleware: new CsrfMiddleware({ sessionManager, securityEventRecorder }),
        routeGuards: new RouteGuards({ authenticationMiddleware, authorizationMiddleware })
    };
}

module.exports = { createSecurity };
