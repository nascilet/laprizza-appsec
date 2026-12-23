
const ApplicationError = require('./ApplicationError');

class ConflictError extends ApplicationError {
    constructor(message, code = 'CONFLICT') {
        super(message, code);
    }
}

module.exports = ConflictError;
