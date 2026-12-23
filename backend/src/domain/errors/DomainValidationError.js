
class DomainValidationError extends Error {
    // details: optional list of every problem found, for validations that
    // must explain all errors at once (e.g. supplier scenario imports).
    constructor(message, details = undefined) {
        super(message);
        this.name = 'DomainValidationError';

        if (Array.isArray(details)) {
            this.details = [...details];
        }
    }
}

module.exports = DomainValidationError;
