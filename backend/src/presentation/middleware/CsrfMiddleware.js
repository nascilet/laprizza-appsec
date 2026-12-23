'use strict';

const SecurityEventRecorder = require('../security/SecurityEventRecorder');

const { TYPES } = SecurityEventRecorder;

const SAFE_METHODS = new Set([
    'GET',
    'HEAD',
    'OPTIONS'
]);

function isPublicRegistration(req) {
    return (
        req.method === 'POST' &&
        req.path === '/auth/register'
    );
}

function isPublicLogin(req) {
    return (
        req.method === 'POST' &&
        req.path === '/auth/login'
    );
}

function isGoogleRegistration(req) {
    return (
        req.method === 'POST' &&
        req.path === '/auth/google/registration'
    );
}

function isGoogleActivation(req) {
    return (
        req.method === 'POST' &&
        req.path === '/auth/google/activation'
    );
}

function isInvitationAcceptance(req) {
    return (
        req.method === 'POST' &&
        req.path === '/invitations/accept'
    );
}

function isPasswordRecovery(req) {
    return (
        req.method === 'POST' &&
        (
            req.path === '/auth/password-recovery' ||
            req.path === '/auth/password-reset'
        )
    );
}

// Public by design: they start a session or are protected by a single-use token
// or the Origin check, so there is no session to bind a CSRF token to.
const PUBLIC_REQUESTS = [
    isPublicRegistration,
    isPublicLogin,
    isGoogleRegistration,
    isGoogleActivation,
    isInvitationAcceptance,
    isPasswordRecovery
];

// AA04: state-changing requests made with a session must carry the CSRF
// token bound to that session.
class CsrfMiddleware {
    constructor({ sessionManager, securityEventRecorder }) {
        this.sessionManager = sessionManager;
        this.securityEventRecorder = securityEventRecorder;

        this.protect = this.protect.bind(this);
    }

    async protect(req, res, next) {
        if (SAFE_METHODS.has(req.method) || PUBLIC_REQUESTS.some(isPublic => isPublic(req))) {
            return next();
        }

        // Without a session cookie there is no authenticated session to validate.
        if (!this.sessionManager.readToken(req)) {
            return next();
        }

        try {
            const payload = await this.sessionManager.verify(req);

            if (!payload) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.CSRF_REJECTED,
                    status: 401,
                    reason: 'invalid_session'
                });

                return res.status(401).json({
                    message: 'Sessão inválida ou expirada.'
                });
            }

            if (!this.sessionManager.verifyCsrfToken(payload, req.get('X-CSRF-Token'))) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.CSRF_REJECTED,
                    status: 403,
                    reason: 'invalid_csrf_token',
                    userId: payload.sub,
                    roles: Array.isArray(payload.roles) ? payload.roles : []
                });

                return res.status(403).json({
                    message: 'Token CSRF inválido ou em falta.'
                });
            }

            return next();
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = CsrfMiddleware;
