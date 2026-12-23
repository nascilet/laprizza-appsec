const DomainValidationError = require('../errors/DomainValidationError');

const VALUES = Object.freeze({
    INTERNAL: 'INTERNAL',
    PURCHASED: 'PURCHASED'
});

// Tells planning whether a shortage is produced from a Recipe or bought as a whole.
class ProductionMode {
    static get VALUES() {
        return VALUES;
    }

    static validate(value) {
        if (!Object.values(VALUES).includes(value)) {
            throw new DomainValidationError(
                `Production mode must be one of: ${Object.values(VALUES).join(', ')}.`
            );
        }

        return value;
    }
}

module.exports = ProductionMode;
