const ApplicationError = require('./ApplicationError');

const KINDS = Object.freeze({
    INVALID_INPUT: 'INVALID_INPUT',
    NOT_FOUND: 'NOT_FOUND',
    MISSING_INFORMATION: 'MISSING_INFORMATION',
    UNAVAILABLE: 'UNAVAILABLE',
    // The planning service answered with a result that breaks its contract.
    CONTRACT_VIOLATION: 'CONTRACT_VIOLATION'
});

// AI05: failure reported by the planning service. `code` is the machine-readable
// code of the AI05 contract; `kind` lets the presentation choose the HTTP status.
class PlanningError extends ApplicationError {
    static get KINDS() {
        return KINDS;
    }

    constructor(kind, code, message, problems) {
        super(message, code);
        this.kind = kind;
        this.problems = problems;
    }
}

module.exports = PlanningError;
