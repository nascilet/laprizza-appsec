'use strict';

const SecurityEventRecorder = require('./SecurityEventRecorder');

const { TYPES, ACTOR_KINDS } = SecurityEventRecorder;

// AA09: keeps the response body's error code (never the body) for the record.
function watchResponse(res) {
    const seen = { code: null, body: null };
    const json = res.json.bind(res);

    res.json = (body) => {
        // Domain objects answer with their JSON form.
        const plain = body && typeof body.toJSON === 'function' ? body.toJSON() : body;
        seen.body = plain;
        seen.code = plain && typeof plain === 'object' && typeof plain.code === 'string' ? plain.code : null;
        return json(body);
    };

    return seen;
}

// Login failures carry no machine code in their body; the status tells them
// apart without naming the account.
const LOGIN_FAILURES = Object.freeze({
    400: 'INVALID_REQUEST',
    401: 'INVALID_CREDENTIALS',
    403: 'ACCOUNT_NOT_ALLOWED',
    409: 'SESSION_ALREADY_ACTIVE',
    429: 'TOO_MANY_ATTEMPTS'
});

const failureCode = (status, code) => code ?? `HTTP_${status}`;

// Express restores req.params and req.baseUrl when an error leaves the router,
// before the response finishes; the record uses the request as it arrived.
function requestView(req) {
    return Object.freeze({
        method: req.method,
        baseUrl: req.baseUrl,
        path: req.path,
        ip: req.ip,
        params: { ...req.params },
        body: req.body,
        auth: req.auth ?? null,
        correlationId: req.correlationId ?? null,
        get: (name) => req.get(name)
    });
}

const call = (value, ...args) => (typeof value === 'function' ? value(...args) : value);

class RouteGuards {
    constructor({ authenticationMiddleware, authorizationMiddleware, securityEventRecorder }) {
        this.authenticate = authenticationMiddleware.authenticate;
        this.optionalAuthenticate = authenticationMiddleware.optionalAuthenticate;
        this.authorize = authorizationMiddleware.requireRoles;
        // AA08: routes of the operational capabilities name a permission of
        // the matrix (domain/user/Permission.js) instead of a list of roles.
        this.requirePermission = authorizationMiddleware.requirePermission;
        // Optional, so test doubles of the guards may leave it out.
        this.securityEventRecorder = securityEventRecorder ?? null;

        this.audit = this.audit.bind(this);
        this.auditAuthentication = this.auditAuthentication.bind(this);
    }

    // AA09 (ADR-0037): declared right after the guard of a state-changing
    // route. When the response finishes it records the change with its actor,
    // target and outcome. Refusals by the guard are recorded by AA05.
    //   targetId(req, body) and details(req, body) read only what they name.
    audit({ action, targetType, targetId = null, details = null, type = TYPES.CHANGE, actorKind = null }) {
        return (req, res, next) => {
            if (!this.securityEventRecorder) return next();

            const seen = watchResponse(res);
            const view = requestView(req);

            res.on('finish', () => {
                const body = seen.body && typeof seen.body === 'object' ? seen.body : {};
                const auth = view.auth;

                this.securityEventRecorder.record(view, {
                    type,
                    status: res.statusCode,
                    reason: action.toLowerCase(),
                    outcome: SecurityEventRecorder.outcomeOf(res.statusCode),
                    action,
                    actorKind: actorKind ?? (auth ? ACTOR_KINDS.USER : ACTOR_KINDS.ANONYMOUS),
                    userId: auth?.userId ?? null,
                    roles: auth?.roles ?? [],
                    targetType,
                    targetId: call(targetId, view, body) ?? null,
                    code: res.statusCode >= 400 ? failureCode(res.statusCode, seen.code) : null,
                    details: call(details, view, body) ?? null
                });
            });

            return next();
        };
    }

    // AA09: a password login. The response holds the user id on success.
    auditAuthentication(action) {
        return (req, res, next) => {
            if (!this.securityEventRecorder) return next();

            const seen = watchResponse(res);
            const view = requestView(req);

            res.on('finish', () => {
                const body = seen.body && typeof seen.body === 'object' ? seen.body : {};

                this.securityEventRecorder.recordAuthentication(view, {
                    action,
                    status: res.statusCode,
                    userId: res.statusCode < 400 ? body.id ?? null : null,
                    roles: res.statusCode < 400 && Array.isArray(body.roles) ? body.roles : [],
                    code: res.statusCode >= 400
                        ? seen.code ?? LOGIN_FAILURES[res.statusCode] ?? failureCode(res.statusCode, null)
                        : null
                });
            });

            return next();
        };
    }
}

module.exports = RouteGuards;
