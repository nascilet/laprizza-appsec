const ApplicationError = require('./ApplicationError');

// The requester could not be identified, e.g. invalid credentials (HTTP 401).
class AuthenticationError extends ApplicationError {
    constructor(message) {
        super(message, 'UNAUTHENTICATED');
    }
}

module.exports = AuthenticationError;
