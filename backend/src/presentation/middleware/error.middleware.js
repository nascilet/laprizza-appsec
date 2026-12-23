const DomainValidationError = require('../../domain/errors/DomainValidationError');
const ValidationError = require('../../application/errors/ValidationError');
const AuthenticationError = require('../../application/errors/AuthenticationError');
const ForbiddenError = require('../../application/errors/ForbiddenError');
const NotFoundError = require('../../application/errors/NotFoundError');
const ConflictError = require('../../application/errors/ConflictError');
const TooManyRequestsError = require('../../application/errors/TooManyRequestsError');
const ServiceUnavailableError = require('../../application/errors/ServiceUnavailableError');
const PlanningError = require('../../application/errors/PlanningError');

// The only place where Domain and Application errors are translated into
// HTTP status codes (ADR-0006). Inner layers never set HTTP statuses.
const STATUS_BY_ERROR = [
    [DomainValidationError, 400],
    [ValidationError, 400],
    [AuthenticationError, 401],
    [ForbiddenError, 403],
    [NotFoundError, 404],
    [ConflictError, 409],
    [TooManyRequestsError, 429],
    [ServiceUnavailableError, 503]
];

const STATUS_BY_PLANNING_KIND = {
    [PlanningError.KINDS.INVALID_INPUT]: 400,
    [PlanningError.KINDS.NOT_FOUND]: 404,
    [PlanningError.KINDS.MISSING_INFORMATION]: 422,
    [PlanningError.KINDS.UNAVAILABLE]: 503,
    [PlanningError.KINDS.CONTRACT_VIOLATION]: 502
};

function statusOf(error) {
    if (error instanceof PlanningError) {
        return STATUS_BY_PLANNING_KIND[error.kind] ?? 500;
    }

    const match = STATUS_BY_ERROR.find(([ErrorType]) => error instanceof ErrorType);

    if (match) {
        return match[1];
    }

    // Malformed JSON body rejected by express.json().
    if (error.type === 'entity.parse.failed') {
        return 400;
    }

    // SEC-05 (OWASP Top 10:2025 A10): other client errors of the body parser (body over the limit: 413,
    // unsupported charset or encoding: 415) keep their status instead of being
    // reported, and logged, as internal errors.
    if (
        error.expose === true &&
        Number.isInteger(error.status) &&
        error.status >= 400 &&
        error.status < 500
    ) {
        return error.status;
    }

    return 500;
}

function errorHandler(err, req, res, next) {
    const statusCode = statusOf(err);

    if (statusCode === 500) {
        console.error(err);
    }

    // AA01: tells the client when it may try again.
    if (err instanceof TooManyRequestsError && err.retryAfterSeconds > 0) {
        res.set('Retry-After', String(err.retryAfterSeconds));
    }

    const body = {
        message: statusCode === 500
            ? 'Ocorreu um erro interno no servidor.'
            : err.message
    };

    if (statusCode === 400 && Array.isArray(err.details)) {
        body.details = err.details;
    }

    if (err instanceof ConflictError && err.code !== 'CONFLICT') {
        body.code = err.code;
    }

    // BCK14: the items a conflict refers to (e.g. the pizzas of a stale plan).
    if (err instanceof ConflictError && Array.isArray(err.details)) {
        body.details = err.details;
    }

    // AI05 contract: machine-readable code and the problems found.
    if (err instanceof PlanningError) {
        body.code = err.code;

        if (Array.isArray(err.problems)) {
            body.problems = err.problems;
        }
    }

    return res.status(statusCode).json(body);
}

module.exports = errorHandler;
