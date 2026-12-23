const ApplicationError = require('./ApplicationError');

class TooManyRequestsError extends ApplicationError {
    constructor(message, retryAfterSeconds = 0) {
        super(message, 'TOO_MANY_REQUESTS');
        this.retryAfterSeconds = retryAfterSeconds;
    }
}

module.exports = TooManyRequestsError;
