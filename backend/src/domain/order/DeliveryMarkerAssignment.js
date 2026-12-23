'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { isOpaqueId } = require('../shared/identity');
const DeliveryMarker = require('./DeliveryMarker');

const STATUSES = Object.freeze({
    ACTIVE: 'ACTIVE',
    RELEASED: 'RELEASED'
});

const REASON_MAX_LENGTH = 300;

function toDate(value, message) {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new DomainValidationError(message);
    }

    return date;
}

// Reusing a marker creates a new assignment; released ones are kept as history.
// Uniqueness of the ACTIVE assignment per marker is enforced by a database index.
class DeliveryMarkerAssignment {
    #id;
    #markerCode;
    #orderId;
    #orderNumber;
    #status;
    #assignedAt;
    #releasedAt;
    #releasedBy;
    #releaseReason;
    #version;

    static assign({ id, markerCode, orderId, orderNumber, assignedAt }) {
        return new DeliveryMarkerAssignment({
            id,
            markerCode,
            orderId,
            orderNumber,
            assignedAt,
            status: STATUSES.ACTIVE
        });
    }

    constructor({
        id,
        markerCode,
        orderId,
        orderNumber,
        status,
        assignedAt,
        releasedAt = null,
        releasedBy = null,
        releaseReason = null,
        version = 0
    } = {}) {
        if (!isOpaqueId(id)) {
            throw new DomainValidationError('O identificador da atribuição do marcador é inválido.');
        }

        if (!isOpaqueId(orderId)) {
            throw new DomainValidationError('A atribuição do marcador tem de identificar a encomenda.');
        }

        if (!Object.values(STATUSES).includes(status)) {
            throw new DomainValidationError(
                `O estado da atribuição tem de ser um de: ${Object.values(STATUSES).join(', ')}.`
            );
        }

        this.#id = id;
        this.#markerCode = new DeliveryMarker(markerCode).code;
        this.#orderId = orderId;
        this.#orderNumber = orderNumber;
        this.#status = status;
        this.#assignedAt = toDate(assignedAt, 'A data de atribuição do marcador é inválida.');
        this.#releasedAt = releasedAt === null ? null : toDate(releasedAt, 'A data de libertação do marcador é inválida.');
        this.#releasedBy = releasedBy;
        this.#releaseReason = releaseReason;
        this.#version = version;

        if ((status === STATUSES.RELEASED) !== (this.#releasedAt !== null)) {
            throw new DomainValidationError('Só uma atribuição libertada tem data de libertação.');
        }
    }

    get id() {
        return this.#id;
    }

    get markerCode() {
        return this.#markerCode;
    }

    get orderId() {
        return this.#orderId;
    }

    get orderNumber() {
        return this.#orderNumber;
    }

    get status() {
        return this.#status;
    }

    get isActive() {
        return this.#status === STATUSES.ACTIVE;
    }

    get assignedAt() {
        return new Date(this.#assignedAt);
    }

    get releasedAt() {
        return this.#releasedAt === null ? null : new Date(this.#releasedAt);
    }

    get releasedBy() {
        return this.#releasedBy;
    }

    get releaseReason() {
        return this.#releaseReason;
    }

    get version() {
        return this.#version;
    }

    // A manual release (with releasedBy) requires a reason.
    release({ now, releasedBy = null, reason = null } = {}) {
        if (!this.isActive) {
            throw new DomainValidationError(`O marcador ${this.#markerCode} já foi libertado.`);
        }

        let cleanReason = null;

        if (releasedBy !== null) {
            if (typeof reason !== 'string' || !reason.trim()) {
                throw new DomainValidationError('A libertação manual de um marcador exige um motivo.');
            }

            cleanReason = reason.trim();

            if (cleanReason.length > REASON_MAX_LENGTH) {
                throw new DomainValidationError(
                    `O motivo da libertação pode ter no máximo ${REASON_MAX_LENGTH} caracteres.`
                );
            }
        }

        this.#status = STATUSES.RELEASED;
        this.#releasedAt = toDate(now, 'A data de libertação do marcador é inválida.');
        this.#releasedBy = releasedBy;
        this.#releaseReason = cleanReason;
    }

    toJSON() {
        return {
            id: this.#id,
            markerCode: this.#markerCode,
            orderId: this.#orderId,
            orderNumber: this.#orderNumber,
            status: this.#status,
            assignedAt: this.assignedAt,
            releasedAt: this.releasedAt,
            releasedBy: this.#releasedBy,
            releaseReason: this.#releaseReason
        };
    }
}

DeliveryMarkerAssignment.STATUSES = STATUSES;

module.exports = DeliveryMarkerAssignment;
