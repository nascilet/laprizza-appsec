const DomainValidationError = require('../errors/DomainValidationError');

'use strict';

const INVITATION_STATUS = Object.freeze({
    PENDING: 'pending',
    EXPIRED: 'expired',
    USED: 'used',
    REVOKED: 'revoked'
});

const INVITATION_CREATOR_TYPE = Object.freeze({
    SYSTEM: 'system',
    ADMINISTRATOR: 'administrator'
});

class Invitation {
    constructor({
        id,
        userId,
        email,
        tokenHash,
        expiresAt,
        createdBy = null,
        createdByType = createdBy === null
            ? INVITATION_CREATOR_TYPE.SYSTEM
            : INVITATION_CREATOR_TYPE.ADMINISTRATOR,
        status = INVITATION_STATUS.PENDING,
        createdAt = new Date(),
        updatedAt = createdAt,
        usedAt = null,
        revokedAt = null,
        revokedBy = null
    }) {
        if (!id || typeof id !== 'string') {
            throw new DomainValidationError('O convite tem de possuir um identificador.');
        }

        if (!userId || typeof userId !== 'string') {
            throw new DomainValidationError('O convite tem de estar associado a um utilizador.');
        }

        if (!email || typeof email !== 'string' || !email.trim()) {
            throw new DomainValidationError('O convite tem de possuir um email válido.');
        }

        if (!tokenHash || typeof tokenHash !== 'string') {
            throw new DomainValidationError('O convite tem de possuir um token protegido.');
        }

        if (
            createdBy !== null &&
            (typeof createdBy !== 'string' || !createdBy.trim())
        ) {
            throw new DomainValidationError('O identificador do autor do convite é inválido.');
        }

        if (
            !Object.values(INVITATION_CREATOR_TYPE).includes(createdByType)
        ) {
            throw new DomainValidationError('O tipo de autor do convite é inválido.');
        }

        if (
            createdByType === INVITATION_CREATOR_TYPE.SYSTEM &&
            createdBy !== null
        ) {
            throw new DomainValidationError(
                'Um convite criado pelo sistema não pode identificar um Administrator.'
            );
        }

        if (
            createdByType === INVITATION_CREATOR_TYPE.ADMINISTRATOR &&
            createdBy === null
        ) {
            throw new DomainValidationError(
                'Um convite criado por um Administrator tem de identificar o autor.'
            );
        }

        if (!Object.values(INVITATION_STATUS).includes(status)) {
            throw new DomainValidationError('O estado do convite é inválido.');
        }

        const validDate = (date) =>
            date instanceof Date && !Number.isNaN(date.getTime());

        if (
            !validDate(expiresAt) ||
            !validDate(createdAt) ||
            !validDate(updatedAt)
        ) {
            throw new DomainValidationError('As datas do convite são inválidas.');
        }

        if (expiresAt <= createdAt) {
            throw new DomainValidationError(
                'A validade do convite tem de ser posterior à criação.'
            );
        }

        if (usedAt !== null && !validDate(usedAt)) {
            throw new DomainValidationError('A data de utilização é inválida.');
        }

        if (revokedAt !== null && !validDate(revokedAt)) {
            throw new DomainValidationError('A data de revogação é inválida.');
        }

        if (
            revokedBy !== null &&
            (typeof revokedBy !== 'string' || !revokedBy.trim())
        ) {
            throw new DomainValidationError(
                'O identificador do autor da revogação é inválido.'
            );
        }

        if (
            status === INVITATION_STATUS.USED &&
            (usedAt === null || revokedAt !== null || revokedBy !== null)
        ) {
            throw new DomainValidationError(
                'Um convite utilizado tem de possuir data de utilização e não pode estar revogado.'
            );
        }

        if (
            status === INVITATION_STATUS.REVOKED &&
            (revokedAt === null || usedAt !== null)
        ) {
            throw new DomainValidationError(
                'Um convite revogado tem de possuir data de revogação e não pode estar utilizado.'
            );
        }

        if (
            status !== INVITATION_STATUS.REVOKED &&
            revokedBy !== null
        ) {
            throw new DomainValidationError(
                'Um convite não revogado não pode identificar um autor de revogação.'
            );
        }

        if (
            (status === INVITATION_STATUS.PENDING ||
                status === INVITATION_STATUS.EXPIRED) &&
            (usedAt !== null || revokedAt !== null)
        ) {
            throw new DomainValidationError(
                'Um convite pendente ou expirado não pode possuir data de utilização ou revogação.'
            );
        }

        this.id = id;
        this.userId = userId;
        this.email = email.trim().toLowerCase();
        this.tokenHash = tokenHash;
        this.expiresAt = expiresAt;
        this.createdBy = createdBy;
        this.createdByType = createdByType;
        this.status = status;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
        this.usedAt = usedAt;
        this.revokedAt = revokedAt;
        this.revokedBy = revokedBy;
    }

    isExpired(date = new Date()) {
        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError(
                'A data utilizada para verificar a validade é inválida.'
            );
        }

        return date >= this.expiresAt;
    }

    markAsUsed(date = new Date()) {
        if (this.status !== INVITATION_STATUS.PENDING) {
            throw new DomainValidationError(
                'Só é possível aceitar convites pendentes.'
            );
        }

        if (this.isExpired(date)) {
            throw new DomainValidationError('O convite já expirou.');
        }

        this.status = INVITATION_STATUS.USED;
        this.usedAt = date;
        this.updatedAt = date;
    }

    revoke(date = new Date(), revokedBy = null) {
        if (this.status !== INVITATION_STATUS.PENDING) {
            throw new DomainValidationError(
                'Só é possível revogar convites pendentes.'
            );
        }

        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de revogação é inválida.');
        }

        if (
            revokedBy !== null &&
            (typeof revokedBy !== 'string' || !revokedBy.trim())
        ) {
            throw new DomainValidationError(
                'O identificador do autor da revogação é inválido.'
            );
        }

        this.status = INVITATION_STATUS.REVOKED;
        this.revokedAt = date;
        this.revokedBy = revokedBy;
        this.updatedAt = date;
    }

    markAsExpired(date = new Date()) {
        if (this.status !== INVITATION_STATUS.PENDING) {
            throw new DomainValidationError(
                'Só é possível expirar convites pendentes.'
            );
        }

        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de expiração é inválida.');
        }

        if (!this.isExpired(date)) {
            throw new DomainValidationError(
                'O convite ainda está dentro do prazo de validade.'
            );
        }

        this.status = INVITATION_STATUS.EXPIRED;
        this.updatedAt = date;
    }
}

module.exports = {
    Invitation,
    INVITATION_STATUS,
    INVITATION_CREATOR_TYPE
};
