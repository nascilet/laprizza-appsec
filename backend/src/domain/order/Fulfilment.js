'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const DeliveryMarker = require('./DeliveryMarker');

const TYPES = Object.freeze({
    TABLE: 'TABLE',
    NON_TABLE: 'NON_TABLE'
});

class Fulfilment {
    #type;
    #marker;

    constructor({ type, markerCode = null } = {}) {
        if (!Object.values(TYPES).includes(type)) {
            throw new DomainValidationError(
                `O tipo de entrega tem de ser um de: ${Object.values(TYPES).join(', ')}.`
            );
        }

        if (type === TYPES.TABLE) {
            this.#marker = new DeliveryMarker(markerCode);
        } else {
            if (markerCode !== null && markerCode !== undefined && markerCode !== '') {
                throw new DomainValidationError(
                    'Só uma encomenda entregue na mesa tem marcador de entrega.',
                    [{ path: 'fulfilment.markerCode', code: 'MARKER_NOT_ALLOWED', message: 'Marcador não permitido.' }]
                );
            }

            this.#marker = null;
        }

        this.#type = type;
        Object.freeze(this);
    }

    static table(markerCode) {
        return new Fulfilment({ type: TYPES.TABLE, markerCode });
    }

    static nonTable() {
        return new Fulfilment({ type: TYPES.NON_TABLE });
    }

    get type() {
        return this.#type;
    }

    get isTable() {
        return this.#type === TYPES.TABLE;
    }

    get markerCode() {
        return this.#marker?.code ?? null;
    }

    toJSON() {
        return { type: this.#type, markerCode: this.markerCode };
    }
}

Fulfilment.TYPES = TYPES;

module.exports = Fulfilment;
