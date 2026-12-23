'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { isCustomerNumber, isOpaqueId } = require('../shared/identity');

const KINDS = Object.freeze({
    ACCOUNT: 'ACCOUNT',
    GUEST: 'GUEST'
});

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

// Who submitted the order. Only identifiers and the guest token hash, no
// personal data (GDPR).
class ClientReference {
    #kind;
    #customerNumber;
    #userId;
    #accessTokenHash;

    constructor({ kind, customerNumber = null, userId = null, accessTokenHash = null } = {}) {
        if (kind === KINDS.ACCOUNT) {
            if (!isCustomerNumber(customerNumber)) {
                throw new DomainValidationError('Uma encomenda de conta exige o número de cliente.');
            }

            if (!isOpaqueId(userId)) {
                throw new DomainValidationError('Uma encomenda de conta exige o utilizador que a submeteu.');
            }

            if (accessTokenHash !== null) {
                throw new DomainValidationError('Uma encomenda de conta não tem token de convidado.');
            }
        } else if (kind === KINDS.GUEST) {
            if (typeof accessTokenHash !== 'string' || !SHA256_HEX_PATTERN.test(accessTokenHash)) {
                throw new DomainValidationError('Uma encomenda de convidado exige o hash do token de acesso.');
            }

            if (customerNumber !== null || userId !== null) {
                throw new DomainValidationError('Uma encomenda de convidado não pertence a uma conta.');
            }
        } else {
            throw new DomainValidationError(
                `O tipo de cliente tem de ser um de: ${Object.values(KINDS).join(', ')}.`
            );
        }

        this.#kind = kind;
        this.#customerNumber = customerNumber;
        this.#userId = userId;
        this.#accessTokenHash = accessTokenHash;
        Object.freeze(this);
    }

    static account({ customerNumber, userId }) {
        return new ClientReference({ kind: KINDS.ACCOUNT, customerNumber, userId });
    }

    static guest(accessTokenHash) {
        return new ClientReference({ kind: KINDS.GUEST, accessTokenHash });
    }

    get kind() {
        return this.#kind;
    }

    get isGuest() {
        return this.#kind === KINDS.GUEST;
    }

    get customerNumber() {
        return this.#customerNumber;
    }

    get userId() {
        return this.#userId;
    }

    get accessTokenHash() {
        return this.#accessTokenHash;
    }

    toJSON() {
        return {
            kind: this.#kind,
            customerNumber: this.#customerNumber,
            userId: this.#userId,
            accessTokenHash: this.#accessTokenHash
        };
    }
}

ClientReference.KINDS = KINDS;

module.exports = ClientReference;
