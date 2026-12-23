const MAX_TEXT_LENGTH = 300;
const MAX_DETAIL_ITEMS = 20;

const SECURITY_EVENT_TYPES = Object.freeze({
    AUTHENTICATION_REQUIRED: 'authentication_required',
    ACCESS_DENIED: 'access_denied',
    CSRF_REJECTED: 'csrf_rejected',
    // AA09 (ADR-0037)
    AUTHENTICATION: 'authentication',
    CHANGE: 'change',
    SERVICE_ACCESS: 'service_access'
});

const OUTCOMES = Object.freeze({
    SUCCESS: 'SUCCESS',
    FAILURE: 'FAILURE',
    DENIED: 'DENIED'
});

const ACTOR_KINDS = Object.freeze({
    USER: 'USER',
    SERVICE: 'SERVICE',
    ANONYMOUS: 'ANONYMOUS'
});

function shorten(value) {
    return typeof value === 'string' && value
        ? value.slice(0, MAX_TEXT_LENGTH)
        : null;
}

function detailValue(value) {
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'string') return shorten(value);
    if (Array.isArray(value)) {
        return value
            .slice(0, MAX_DETAIL_ITEMS)
            .filter(item => ['string', 'number', 'boolean'].includes(typeof item))
            .map(item => (typeof item === 'string' ? shorten(item) : item));
    }
    return undefined;
}

// Only flat, short values: a route can never put a body, a token or a nested
// object into a record by mistake.
function safeDetails(details) {
    if (!details || typeof details !== 'object') return null;

    const entries = Object.entries(details)
        .slice(0, MAX_DETAIL_ITEMS)
        .map(([key, value]) => [key, detailValue(value)])
        .filter(([, value]) => value !== undefined && value !== null);

    return entries.length ? Object.fromEntries(entries) : null;
}

// AA05: records a refused access attempt with enough information for
// investigation. AA09: also logins, changes and service accesses, with the
// actor, the target, the outcome and the correlation identifier. It never
// receives passwords, cookies, session tokens or emails.
class RecordSecurityEventService {
    static get TYPES() {
        return SECURITY_EVENT_TYPES;
    }

    static get OUTCOMES() {
        return OUTCOMES;
    }

    static get ACTOR_KINDS() {
        return ACTOR_KINDS;
    }

    constructor(securityEventRepository) {
        if (!securityEventRepository) {
            throw new Error('RecordSecurityEventService requer SecurityEventRepository.');
        }

        this.securityEventRepository = securityEventRepository;
    }

    async execute({
        type,
        status,
        reason,
        method,
        path,
        ip,
        userAgent,
        userId = null,
        roles = [],
        requiredRoles = [],
        requiredPermission = null,
        outcome = OUTCOMES.DENIED,
        action = null,
        actorKind = null,
        targetType = null,
        targetId = null,
        correlationId = null,
        code = null,
        details = null
    }) {
        await this.securityEventRepository.record({
            type,
            status,
            reason,
            method,
            path: shorten(path) || '/',
            ip: shorten(ip),
            userAgent: shorten(userAgent),
            userId: userId ? String(userId) : null,
            roles: Array.isArray(roles) ? roles : [],
            requiredRoles: Array.isArray(requiredRoles) ? requiredRoles : [],
            requiredPermission: typeof requiredPermission === 'string' ? requiredPermission : null,
            outcome: Object.values(OUTCOMES).includes(outcome) ? outcome : OUTCOMES.DENIED,
            action: shorten(action),
            actorKind: Object.values(ACTOR_KINDS).includes(actorKind)
                ? actorKind
                : (userId ? ACTOR_KINDS.USER : ACTOR_KINDS.ANONYMOUS),
            targetType: shorten(targetType),
            targetId: targetId === null || targetId === undefined ? null : shorten(String(targetId)),
            correlationId: shorten(correlationId),
            code: shorten(code),
            details: safeDetails(details),
            timeZone: 'UTC'
        });
    }
}

module.exports = RecordSecurityEventService;
