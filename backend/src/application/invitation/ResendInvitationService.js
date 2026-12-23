
class ResendInvitationService {
    constructor(
        invitationRepository,
        userRepository,
        createInvitationService
    ) {
        if (
            !invitationRepository ||
            !userRepository ||
            !createInvitationService
        ) {
            throw new Error(
                'ResendInvitationService requer InvitationRepository, ' +
                'UserRepository e CreateInvitationService.'
            );
        }

        this.invitationRepository = invitationRepository;
        this.userRepository = userRepository;
        this.createInvitationService = createInvitationService;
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
            throw new Error('O identificador do Administrador é obrigatório.');
        }

        const invitation =
            await this.invitationRepository.findById(invitationId);

        if (!invitation) {
            throw new Error('Convite não encontrado.');
        }

        const user = await this.userRepository.findById(
            invitation.userId
        );

        if (!user) {
            throw new Error(
                'A conta associada ao convite não existe.'
            );
        }

        if (user.active) {
            throw new Error(
                'Não é possível reenviar um convite para uma conta ativa.'
            );
        }

        // A criação do novo convite revoga os convites pendentes anteriores.
        return this.createInvitationService.createForUser(
            user,
            requestingUserId
        );
    }
}

module.exports = ResendInvitationService;
