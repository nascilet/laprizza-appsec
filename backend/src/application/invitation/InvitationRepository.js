'use strict';

class InvitationRepository {
    async create(invitation, session = null) {
        throw new Error('Método create não implementado.');
    }

    async findById(id) {
        throw new Error('Método findById não implementado.');
    }

    async findByTokenHash(tokenHash) {
        throw new Error('Método findByTokenHash não implementado.');
    }

    async findPendingByUserId(userId) {
        throw new Error(
            'Método findPendingByUserId não implementado.'
        );
    }

    async findAll() {
        throw new Error('Método findAll não implementado.');
    }

    async revokePendingByUserId(
        userId,
        date = new Date(),
        session = null
    ) {
        throw new Error(
            'Método revokePendingByUserId não implementado.'
        );
    }

    async revokeById(
        id,
        date = new Date(),
        revokedBy = null
    ) {
        throw new Error('Método revokeById não implementado.');
    }

    async expireById(id, date = new Date()) {
        throw new Error('Método expireById não implementado.');
    }

    async consumePendingByTokenHash(
        tokenHash,
        date = new Date(),
        session = null
    ) {
        throw new Error(
            'Método consumePendingByTokenHash não implementado.'
        );
    }
}

module.exports = InvitationRepository;
