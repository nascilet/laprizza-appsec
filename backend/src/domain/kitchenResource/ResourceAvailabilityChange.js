'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { isOpaqueId } = require('../shared/identity');

const REASON_MAX_LENGTH = 300;

function toDate(value, message) {
    const date = value instanceof Date ? value : new Date(value);

    if (value === null || value === undefined || Number.isNaN(date.getTime())) {
        throw new DomainValidationError(message);
    }

    return date;
}

function requireReason(reason, message) {
    if (typeof reason !== 'string' || !reason.trim()) {
        throw new DomainValidationError(message);
    }

    const clean = reason.trim();

    if (clean.length > REASON_MAX_LENGTH) {
        throw new DomainValidationError(`O motivo pode ter no máximo ${REASON_MAX_LENGTH} caracteres.`);
    }

    return clean;
}

// A period during which a kitchen resource, or some slots of an oven, cannot
// be used (BCK13, AI08). Changes are never rewritten: a mistake is revoked,
// with a reason, and both remain in history. Availability is operational
// state, so it does not create a revision of the kitchen configuration.
class ResourceAvailabilityChange {
    #id;
    #kitchenConfigurationCode;
    #resourceId;
    #from;
    #to;
    #unavailableSlots;
    #reason;
    #createdBy;
    #createdAt;
    #revokedAt;
    #revokedBy;
    #revocationReason;

    // `resource` is the operational resource of the active configuration.
    static record({ id, kitchenConfigurationCode, resource, from, to = null, unavailableSlots = null, reason, createdBy, now }) {
        if (!resource) {
            throw new DomainValidationError(
                'O recurso não existe na configuração ativa da cozinha.',
                [{ path: 'resourceId', code: 'KITCHEN_RESOURCE_MISSING', message: 'Recurso inexistente.' }]
            );
        }

        if (unavailableSlots !== null) {
            if (resource.type !== 'OVEN') {
                throw new DomainValidationError('Só um forno pode ficar parcialmente indisponível (lugares).');
            }

            if (!Number.isInteger(unavailableSlots) || unavailableSlots < 1 || unavailableSlots > resource.capacity) {
                throw new DomainValidationError(
                    `O número de lugares indisponíveis tem de estar entre 1 e ${resource.capacity}.`
                );
            }
        }

        return new ResourceAvailabilityChange({
            id,
            kitchenConfigurationCode,
            resourceId: resource.id,
            from,
            to,
            unavailableSlots,
            reason,
            createdBy,
            createdAt: now
        });
    }

    constructor({
        id,
        kitchenConfigurationCode,
        resourceId,
        from,
        to = null,
        unavailableSlots = null,
        reason,
        createdBy,
        createdAt,
        revokedAt = null,
        revokedBy = null,
        revocationReason = null
    } = {}) {
        if (!isOpaqueId(id)) {
            throw new DomainValidationError('O identificador da alteração de disponibilidade é inválido.');
        }

        if (typeof kitchenConfigurationCode !== 'string' || typeof resourceId !== 'string') {
            throw new DomainValidationError('A alteração tem de identificar a configuração e o recurso.');
        }

        this.#id = id;
        this.#kitchenConfigurationCode = kitchenConfigurationCode;
        this.#resourceId = resourceId;
        this.#from = toDate(from, 'O início da indisponibilidade é obrigatório.');
        this.#to = to === null ? null : toDate(to, 'O fim da indisponibilidade é inválido.');

        if (this.#to !== null && this.#to <= this.#from) {
            throw new DomainValidationError(
                'O fim da indisponibilidade tem de ser posterior ao início.',
                [{ path: 'to', code: 'AVAILABILITY_INTERVAL_INVALID', message: 'Intervalo inválido.' }]
            );
        }

        this.#unavailableSlots = unavailableSlots;
        this.#reason = requireReason(reason, 'Uma alteração de disponibilidade exige um motivo.');
        this.#createdBy = createdBy;
        this.#createdAt = toDate(createdAt, 'A data de registo é inválida.');
        this.#revokedAt = revokedAt === null ? null : toDate(revokedAt, 'A data de revogação é inválida.');
        this.#revokedBy = revokedBy;
        this.#revocationReason = revocationReason;
    }

    get id() {
        return this.#id;
    }

    get kitchenConfigurationCode() {
        return this.#kitchenConfigurationCode;
    }

    get resourceId() {
        return this.#resourceId;
    }

    get from() {
        return new Date(this.#from);
    }

    get to() {
        return this.#to === null ? null : new Date(this.#to);
    }

    get unavailableSlots() {
        return this.#unavailableSlots;
    }

    get isRevoked() {
        return this.#revokedAt !== null;
    }

    // Whether the change still applies at some point of [from, to).
    overlaps(from, to) {
        if (this.isRevoked) {
            return false;
        }

        const startsBeforeEnd = to === null || this.#from < to;
        const endsAfterStart = this.#to === null || this.#to > from;

        return startsBeforeEnd && endsAfterStart;
    }

    revoke({ now, revokedBy, reason }) {
        if (this.isRevoked) {
            throw new DomainValidationError('Esta alteração de disponibilidade já foi revogada.');
        }

        this.#revocationReason = requireReason(reason, 'A revogação exige um motivo.');
        this.#revokedAt = toDate(now, 'A data de revogação é inválida.');
        this.#revokedBy = revokedBy;
    }

    toJSON() {
        return {
            id: this.#id,
            kitchenConfigurationCode: this.#kitchenConfigurationCode,
            resourceId: this.#resourceId,
            from: this.from,
            to: this.to,
            unavailableSlots: this.#unavailableSlots,
            reason: this.#reason,
            createdBy: this.#createdBy,
            createdAt: new Date(this.#createdAt),
            revokedAt: this.#revokedAt === null ? null : new Date(this.#revokedAt),
            revokedBy: this.#revokedBy,
            revocationReason: this.#revocationReason
        };
    }
}

module.exports = ResourceAvailabilityChange;
