'use strict';

const DomainValidationError = require('../errors/DomainValidationError');

const CONTRACT_VERSION = 'laprizza.preparation-planning/v1';
const ID_PATTERN = /^PIS-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function deepFreeze(value) {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

// AI07 (ADR-0025): the planning inputs of one moment — complete order groups,
// kitchen revision, resources, availability and timing rules — in the shared
// contract format. It never changes after capture, so every schedule can be
// traced back to exactly the inputs it was calculated from. It holds no
// customer names, contacts, dietary profiles or client identifiers.
class PlanningInputSnapshot {
    #id;
    #capturedAt;
    #content;

    constructor({ id, capturedAt, content } = {}) {
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
            throw new DomainValidationError('O identificador do snapshot de planeamento é inválido (ex.: PIS-<uuid>).');
        }

        if (!content || typeof content !== 'object' || content.snapshotId !== id) {
            throw new DomainValidationError('O conteúdo do snapshot de planeamento não corresponde ao seu identificador.');
        }

        if (content.contractVersion !== CONTRACT_VERSION) {
            throw new DomainValidationError(`O snapshot de planeamento tem de seguir o contrato ${CONTRACT_VERSION}.`);
        }

        const captured = new Date(capturedAt);

        if (Number.isNaN(captured.getTime())) {
            throw new DomainValidationError('A data de captura do snapshot de planeamento é inválida.');
        }

        this.#id = id;
        this.#capturedAt = captured.getTime();
        this.#content = deepFreeze(structuredClone(content));
    }

    static idFrom(uuid) {
        return `PIS-${uuid}`;
    }

    get id() {
        return this.#id;
    }

    get capturedAt() {
        return new Date(this.#capturedAt);
    }

    get simulation() {
        return this.#content.simulation === true;
    }

    // The snapshot in the contract format, as read by the planning service.
    toContract() {
        return structuredClone(this.#content);
    }
}

PlanningInputSnapshot.CONTRACT_VERSION = CONTRACT_VERSION;

module.exports = PlanningInputSnapshot;
