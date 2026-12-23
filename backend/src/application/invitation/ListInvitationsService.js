
const {
    INVITATION_STATUS
} = require('../../domain/invitation/Invitation');

class ListInvitationsService {
    constructor(invitationRepository) {
        if (!invitationRepository) {
            throw new Error(
                'ListInvitationsService requer InvitationRepository.'
            );
        }

        this.invitationRepository = invitationRepository;
    }

    async execute() {
        const invitations =
            await this.invitationRepository.findAll();

        const now = new Date();

        return invitations.map(invitation => {
            let status = invitation.status;

            if (
                status === INVITATION_STATUS.PENDING &&
                invitation.isExpired(now)
            ) {
                status = INVITATION_STATUS.EXPIRED;
            }

            return {
                id: invitation.id,
                userId: invitation.userId,
                email: invitation.email,
                status,
                expiresAt: invitation.expiresAt,
                createdBy: invitation.createdBy,
                createdAt: invitation.createdAt,
                updatedAt: invitation.updatedAt,
                usedAt: invitation.usedAt,
                revokedAt: invitation.revokedAt
            };
        });
    }
}

module.exports = ListInvitationsService;
