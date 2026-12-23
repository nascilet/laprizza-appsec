const DomainValidationError = require('../errors/DomainValidationError');

const STREET_MAX_LENGTH = 200;
const CITY_MAX_LENGTH = 100;
const POSTAL_CODE_MAX_LENGTH = 20;

// Letters, digits, spaces and hyphens, so that both Portuguese (4200-072) and
// foreign postal codes are accepted.
const POSTAL_CODE_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9 -]*[A-Za-z0-9])?$/;

function requiredText(value, label, maxLength) {
    if (typeof value !== 'string' || !value.trim()) {
        throw new DomainValidationError(`${label} da morada é obrigatório.`);
    }

    const clean = value.trim().replace(/\s+/g, ' ');

    if (clean.length > maxLength) {
        throw new DomainValidationError(
            `${label} da morada não pode ter mais de ${maxLength} caracteres.`
        );
    }

    return clean;
}

// Value Object: two addresses with the same values are the same address.
class Address {
    constructor({ street, city, postalCode } = {}) {
        this.street = requiredText(street, 'A rua', STREET_MAX_LENGTH);
        this.city = requiredText(city, 'A cidade', CITY_MAX_LENGTH);

        const cleanPostalCode = requiredText(
            postalCode,
            'O código postal',
            POSTAL_CODE_MAX_LENGTH
        ).toUpperCase();

        if (!POSTAL_CODE_PATTERN.test(cleanPostalCode)) {
            throw new DomainValidationError('O código postal da morada é inválido.');
        }

        this.postalCode = cleanPostalCode;

        Object.freeze(this);
    }

    static from(value) {
        return value instanceof Address ? value : new Address(value);
    }

    equals(other) {
        return other instanceof Address &&
            this.street.toLowerCase() === other.street.toLowerCase() &&
            this.city.toLowerCase() === other.city.toLowerCase() &&
            this.postalCode === other.postalCode;
    }

    toJSON() {
        return {
            street: this.street,
            city: this.city,
            postalCode: this.postalCode
        };
    }
}

Address.STREET_MAX_LENGTH = STREET_MAX_LENGTH;
Address.CITY_MAX_LENGTH = CITY_MAX_LENGTH;
Address.POSTAL_CODE_MAX_LENGTH = POSTAL_CODE_MAX_LENGTH;

module.exports = Address;
