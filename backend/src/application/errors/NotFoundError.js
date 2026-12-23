
const ApplicationError = require('./ApplicationError');

class NotFoundError extends ApplicationError {
    constructor(message) {
        super(message, 'NOT_FOUND');
    }
}

module.exports = NotFoundError;
