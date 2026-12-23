const DomainValidationError = require('../errors/DomainValidationError');

function validDate(value, message) {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
        throw new DomainValidationError(message);
    }

    return new Date(value);
}

// Value Object: a choice of the Customer, never granted by default, with the
// date of the last decision (GDPR art. 7(1)). Subclasses name the purpose.
class Consent {
    static get label() {
        return 'consentimento';
    }

    constructor({ granted = false, updatedAt = null } = {}) {
        const { label } = this.constructor;

        if (typeof granted !== 'boolean') {
            throw new DomainValidationError(
                `O ${label} tem de ser verdadeiro ou falso.`
            );
        }

        const date = updatedAt === null || updatedAt === undefined
            ? null
            : validDate(
                updatedAt instanceof Date ? updatedAt : new Date(updatedAt),
                `A data do ${label} é inválida.`
            );

        if (granted && date === null) {
            throw new DomainValidationError(
                `Um ${label} concedido tem de ter data.`
            );
        }

        this.granted = granted;
        this.updatedAt = date;

        Object.freeze(this);
    }

    static notGranted() {
        return new this();
    }

    static from(value) {
        if (value instanceof this) {
            return value;
        }

        return value === null || value === undefined
            ? this.notGranted()
            : new this(value);
    }

    // Returns the same instance when nothing changes, so that the date of the
    // last real decision is preserved.
    change(granted, date = new Date()) {
        const { label } = this.constructor;

        if (typeof granted !== 'boolean') {
            throw new DomainValidationError(
                `O ${label} tem de ser verdadeiro ou falso.`
            );
        }

        if (granted === this.granted) {
            return this;
        }

        return new this.constructor({
            granted,
            updatedAt: validDate(date, `A data do ${label} é inválida.`)
        });
    }

    toJSON() {
        return {
            granted: this.granted,
            updatedAt: this.updatedAt
        };
    }
}

module.exports = Consent;
