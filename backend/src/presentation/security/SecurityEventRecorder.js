'use strict';

const RecordSecurityEventService = require('../../application/security/RecordSecurityEventService');

const { OUTCOMES, ACTOR_KINDS } = RecordSecurityEventService;

// AA09: outcome of a finished request, from its HTTP status.
function outcomeOf(status) {
    if (status < 400) return OUTCOMES.SUCCESS;
    if (status === 401 || status === 403) return OUTCOMES.DENIED;
    return OUTCOMES.FAILURE;
}

// AA05: extracts only safe request fields (never cookies, tokens, body, or
// query string) and records the event without delaying the response.
// AA09 (ADR-0037): every record also carries the correlation identifier of the
// request, and the recorder writes logins, changes and service accesses.
class SecurityEventRecorder {
    static get TYPES() {
        return RecordSecurityEventService.TYPES;
    }

    static get OUTCOMES() {
        return OUTCOMES;
    }

    static get ACTOR_KINDS() {
        return ACTOR_KINDS;
    }

    static outcomeOf(status) {
        return outcomeOf(status);
    }

    constructor({ recordSecurityEventService }) {
        this.recordSecurityEventService = recordSecurityEventService;
    }

    record(req, {
        type,
        status,
        reason,
        userId = null,
        roles = [],
        requiredRoles = [],
        requiredPermission = null,
        outcome = OUTCOMES.DENIED,
        action = null,
        actorKind = null,
        targetType = null,
        targetId = null,
        code = null,
        details = null
    }) {
        this.recordSecurityEventService
            .execute({
                type,
                status,
                reason,
                method: req.method,
                path: `${req.baseUrl || ''}${req.path || ''}`,
                ip: req.ip,
                userAgent: req.get?.('User-Agent'),
                userId,
                roles,
                requiredRoles,
                requiredPermission,
                outcome,
                action,
                actorKind,
                targetType,
                targetId,
                correlationId: req.correlationId ?? null,
                code,
                details
            })
            .catch(error => {
                console.error(
                    'Não foi possível registar o evento de segurança:',
                    error.message
                );
            });
    }

    // AA09: a login attempt. A failure never names the account: the email is
    // not recorded, only the error code.
    recordAuthentication(req, { action, status, userId = null, roles = [], code = null }) {
        const succeeded = outcomeOf(status) === OUTCOMES.SUCCESS && Boolean(userId);

        this.record(req, {
            type: RecordSecurityEventService.TYPES.AUTHENTICATION,
            status,
            reason: succeeded ? 'authenticated' : 'authentication_failed',
            // A failed login is a failed authentication, whatever its status.
            outcome: succeeded ? OUTCOMES.SUCCESS : OUTCOMES.FAILURE,
            action,
            actorKind: succeeded ? ACTOR_KINDS.USER : ACTOR_KINDS.ANONYMOUS,
            userId: succeeded ? userId : null,
            roles: succeeded ? roles : [],
            targetType: succeeded ? 'user' : null,
            targetId: succeeded ? userId : null,
            code
        });
    }
}

module.exports = SecurityEventRecorder;
