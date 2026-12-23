const ApplicationError = require('./ApplicationError');

// The requester is identified but not allowed, e.g. an inactive account (HTTP 403).
class ForbiddenError extends ApplicationError {
    constructor(message) {
        super(message, 'FORBIDDEN');
    }
}

module.exports = ForbiddenError;
