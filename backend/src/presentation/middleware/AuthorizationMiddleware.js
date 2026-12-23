'use strict';

const SecurityEventRecorder = require('../security/SecurityEventRecorder');
const { rolesWith } = require('../../domain/user/Permission');

const { TYPES } = SecurityEventRecorder;

// AA05: role-based authorization; must run after AuthenticationMiddleware.
class AuthorizationMiddleware {
    constructor({ securityEventRecorder }) {
        this.securityEventRecorder = securityEventRecorder;

        this.requireRoles = this.requireRoles.bind(this);
        this.requirePermission = this.requirePermission.bind(this);
    }

    // AA08: allows the roles that hold the permission in the operational
    // permission matrix; denials record the permission that was required.
    requirePermission(permission) {
        return this.#guard(rolesWith(permission), { requiredPermission: permission });
    }

    requireRoles(...allowedRoles) {
        return this.#guard(allowedRoles);
    }

    #guard(allowedRoles, details = {}) {
        return (req, res, next) => {
            if (!req.auth) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.AUTHENTICATION_REQUIRED,
                    status: 401,
                    reason: 'missing_session',
                    requiredRoles: allowedRoles,
                    ...details
                });

                return res.status(401).json({
                    message: 'É necessário iniciar sessão.'
                });
            }

            if (!req.auth.roles.some(role => allowedRoles.includes(role))) {
                this.securityEventRecorder.record(req, {
                    type: TYPES.ACCESS_DENIED,
                    status: 403,
                    reason: 'role_not_allowed',
                    userId: req.auth.userId,
                    roles: req.auth.roles,
                    requiredRoles: allowedRoles,
                    ...details
                });

                return res.status(403).json({
                    message: 'Não tens permissões para executar esta operação.'
                });
            }

            return next();
        };
    }
}

module.exports = AuthorizationMiddleware;
