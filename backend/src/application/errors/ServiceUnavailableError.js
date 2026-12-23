const ApplicationError = require('./ApplicationError');

class ServiceUnavailableError extends ApplicationError {
    constructor(message) {
        super(message, 'SERVICE_UNAVAILABLE');
    }
}

module.exports = ServiceUnavailableError;
