'use strict';

const SecurityEventRecorder = require('../security/SecurityEventRecorder');

const { TYPES } = SecurityEventRecorder;

// AA03/AA04: accepts the request only for a valid session that belongs to an
// existing, active user with at least one role. Sets req.auth.
class AuthenticationMiddleware {
    constructor({ sessionManager, getAuthenticatedUserService, securityEventRecorder }) {
        this.sessionManager = sessionManager;
        this.getAuthenticatedUserService = getAuthenticatedUserService;
        this.securityEventRecorder = securityEventRecorder;

        this.authenticate = this.authenticate.bind(this);
        this.optionalAuthenticate = this.optionalAuthenticate.bind(this);
    }

    // For public endpoints that also serve signed-in users (AA08). Without a
    // session cookie the request is anonymous; an invalid session is still a
    // 401, never silently downgraded to anonymous.
    async optionalAuthenticate(req, res, next) {
        if (!this.sessionManager.readToken(req)) {
            req.auth = null;
            return next();
        }

        return this.authenticate(req, res, next);
    }

    async authenticate(req, res, next) {
        try {
            const payload = await this.sessionManager.verify(req);

            if (!payload) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.AUTHENTICATION_REQUIRED,
                    status: 401,
                    reason: 'invalid_or_missing_session'
                });

                return res.status(401).json({
                    message: 'Sessão inválida ou expirada.'
                });
            }

            const user = await this.getAuthenticatedUserService.execute(payload.sub);

            if (!user || !user.active) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.AUTHENTICATION_REQUIRED,
                    status: 401,
                    reason: user ? 'inactive_account' : 'unknown_account',
                    userId: payload.sub
                });

                return res.status(401).json({
                    message: 'Utilizador inexistente ou inativo.'
                });
            }

            // AA03: without active roles there is no access to protected functionality.
            if (user.roles.length === 0) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.ACCESS_DENIED,
                    status: 403,
                    reason: 'account_without_roles',
                    userId: user.id
                });

                return res.status(403).json({
                    message: 'Acesso negado: a conta não tem roles ativas.'
                });
            }

            req.auth = {
                userId: user.id,
                roles: user.roles,
                jti: payload.jti,
                expiresAt: payload.exp,
                tokenPayload: payload
            };

            return next();
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = AuthenticationMiddleware;
