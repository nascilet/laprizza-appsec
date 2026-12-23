const DomainValidationError = require('../errors/DomainValidationError');

class StockUnits {
    constructor(value) {
        if (!Number.isSafeInteger(value) || value < 0) {
            throw new DomainValidationError(
                'Stock units must be a non-negative safe integer.'
            );
        }

        this.value = value;

        Object.freeze(this);
    }

    toJSON() {
        return {
            value: this.value
        };
    }
}

module.exports = StockUnits;