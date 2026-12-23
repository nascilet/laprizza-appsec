'use strict';

const DomainValidationError = require('../errors/DomainValidationError');

// M01-M99. The SPA uses the same pattern.
const DELIVERY_MARKER_PATTERN = /^M(0[1-9]|[1-9][0-9])$/;

// Only trimmed, never upper-cased: "m07" is rejected (BCK12).
class DeliveryMarker {
    #code;

    constructor(code) {
        const value = typeof code === 'string' ? code.trim() : code;

        if (!DeliveryMarker.isValid(value)) {
            throw new DomainValidationError(
                'O marcador de entrega tem de ser um M maiúsculo seguido de dois dígitos, de M01 a M99 (ex.: M07).',
                [{ path: 'fulfilment.markerCode', code: 'MARKER_INVALID', message: 'Marcador inválido.' }]
            );
        }

        this.#code = value;
        Object.freeze(this);
    }

    static isValid(value) {
        return typeof value === 'string' && DELIVERY_MARKER_PATTERN.test(value);
    }

    get code() {
        return this.#code;
    }

    equals(other) {
        return other instanceof DeliveryMarker && other.code === this.#code;
    }

    toString() {
        return this.#code;
    }

    toJSON() {
        return this.#code;
    }
}

DeliveryMarker.PATTERN = DELIVERY_MARKER_PATTERN;

module.exports = DeliveryMarker;
