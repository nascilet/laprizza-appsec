
const ApplicationError = require('./ApplicationError');

class ValidationError extends ApplicationError {
    constructor(message, details = undefined) {
        super(message, 'VALIDATION_ERROR');

        if (Array.isArray(details)) {
            this.details = [...details];
        }
    }
}

module.exports = ValidationError;
