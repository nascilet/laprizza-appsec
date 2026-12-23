'use strict';

const {
    INVITATION_STATUS
} = require('../../domain/invitation/Invitation');

class RevokeInvitationService {
    constructor(invitationRepository) {
        if (!invitationRepository) {
            throw new Error(
                'RevokeInvitationService requer InvitationRepository.'
            );
        }

        this.invitationRepository = invitationRepository;
    }

    async execute({ invitationId, requestingUserId }) {
        if (
            typeof invitationId !== 'string' ||
            !invitationId.trim()
        ) {
            throw new Error('O identificador do convite é obrigatório.');
        }

        if (
            typeof requestingUserId !== 'string' ||
            !requestingUserId.trim()
        ) {
            throw new Error(
                'O identificador do Administrator é obrigatório.'
            );
        }

        const invitation =
            await this.invitationRepository.findById(invitationId);

        if (!invitation) {
            throw new Error('Convite não encontrado.');
        }

        if (invitation.status !== INVITATION_STATUS.PENDING) {
            throw new Error(
                'Só é possível revogar convites pendentes.'
            );
        }

        const now = new Date();

        invitation.revoke(now, requestingUserId);

        // Conditional update: a concurrent acceptance or revocation wins.
        const revoked = await this.invitationRepository.revokeById(
            invitationId,
            now,
            requestingUserId
        );

        if (!revoked) {
            throw new Error(
                'Não foi possível revogar o convite. ' +
                'O seu estado poderá ter sido alterado.'
            );
        }

        return {
            id: invitation.id,
            status: INVITATION_STATUS.REVOKED,
            revokedAt: now,
            revokedBy: requestingUserId
        };
    }
}

module.exports = RevokeInvitationService;
