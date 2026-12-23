'use strict';

const crypto = require('node:crypto');

const DomainValidationError = require('../errors/DomainValidationError');

class PasswordResetToken {
    constructor({
                    id,
                    userId,
                    tokenHash,
                    expiresAt,
                    createdAt = new Date(),
                    usedAt = null
                }) {
        if (typeof id !== 'string' || !id.trim()) {
            throw new DomainValidationError(
                'O pedido de recuperação tem de ter um identificador.'
            );
        }

        if (typeof userId !== 'string' || !userId.trim()) {
            throw new DomainValidationError(
                'O pedido de recuperação tem de estar associado a um utilizador.'
            );
        }

        if (
            typeof tokenHash !== 'string' ||
            !/^[a-f0-9]{64}$/.test(tokenHash)
        ) {
            throw new DomainValidationError(
                'O pedido de recuperação tem de ter um token protegido.'
            );
        }

        const validDate = date =>
            date instanceof Date && !Number.isNaN(date.getTime());

        if (!validDate(createdAt) || !validDate(expiresAt)) {
            throw new DomainValidationError(
                'As datas do pedido de recuperação são inválidas.'
            );
        }

        if (expiresAt <= createdAt) {
            throw new DomainValidationError(
                'A validade tem de ser posterior à criação do pedido.'
            );
        }

        if (usedAt !== null && !validDate(usedAt)) {
            throw new DomainValidationError(
                'A data de utilização é inválida.'
            );
        }

        this.id = id;
        this.userId = userId;
        this.tokenHash = tokenHash;
        this.expiresAt = expiresAt;
        this.createdAt = createdAt;
        this.usedAt = usedAt;
    }


    static issue({ id, userId, now = new Date(), validityMs }) {
        if (!Number.isFinite(validityMs) || validityMs <= 0) {
            throw new DomainValidationError(
                'A validade do pedido de recuperação tem de ser positiva.'
            );
        }

        const token = crypto.randomBytes(32).toString('hex');

        const resetToken = new PasswordResetToken({
            id,
            userId,
            tokenHash: PasswordResetToken.hash(token),
            createdAt: now,
            expiresAt: new Date(now.getTime() + validityMs)
        });

        return { token, resetToken };
    }

    static hash(token) {
        return crypto
            .createHash('sha256')
            .update(token)
            .digest('hex');
    }

    static isWellFormed(token) {
        return typeof token === 'string' &&
            /^[a-fA-F0-9]{64}$/.test(token);
    }

    isExpired(now = new Date()) {
        return now >= this.expiresAt;
    }

    isUsable(now = new Date()) {
        return this.usedAt === null && !this.isExpired(now);
    }
}

module.exports = PasswordResetToken;
