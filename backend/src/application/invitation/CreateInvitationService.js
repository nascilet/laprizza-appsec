'use strict';

const { trimCharacter } = require('../../domain/shared/text');

const crypto = require('crypto');

const {
    Invitation,
    INVITATION_STATUS,
    INVITATION_CREATOR_TYPE
} = require('../../domain/invitation/Invitation');

class CreateInvitationService {
    constructor({
        userRepository,
        invitationRepository,
        invitationEmailService,
        idGenerator,
        transactionManager,
        applicationSettings
    }) {
        if (
            !userRepository ||
            !invitationRepository ||
            !invitationEmailService ||
            !idGenerator ||
            !transactionManager ||
            !applicationSettings
        ) {
            throw new Error(
                'CreateInvitationService requer UserRepository, ' +
                'InvitationRepository, InvitationEmailService, ' +
                'IdGenerator, TransactionManager e ApplicationSettings.'
            );
        }

        this.userRepository = userRepository;
        this.invitationRepository = invitationRepository;
        this.invitationEmailService = invitationEmailService;
        this.idGenerator = idGenerator;
        this.transactionManager = transactionManager;
        this.applicationSettings = applicationSettings;
    }

    // Created by an Administrator.
    async execute({ email, requestingUserId }) {
        if (
            typeof email !== 'string' ||
            !email.trim()
        ) {
            throw new Error('O email é obrigatório.');
        }

        if (
            typeof requestingUserId !== 'string' ||
            !requestingUserId.trim()
        ) {
            throw new Error(
                'O identificador do Administrator é obrigatório.'
            );
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user = await this.userRepository.findByEmail(
            normalizedEmail
        );

        if (!user) {
            throw new Error(
                'Não existe nenhuma conta registada com esse email.'
            );
        }

        if (user.active) {
            throw new Error('A conta já se encontra ativa.');
        }

        return this.createForUser(user, requestingUserId);
    }

    // requestingUserId is null when created automatically (registration).
    async createForUser(user, requestingUserId = null) {
        if (!user || !user.id) {
            throw new Error('A conta de utilizador é inválida.');
        }

        if (user.active) {
            throw new Error(
                'Não é possível convidar uma conta ativa.'
            );
        }

        if (
            requestingUserId !== null &&
            (
                typeof requestingUserId !== 'string' ||
                !requestingUserId.trim()
            )
        ) {
            throw new Error(
                'O identificador do Administrator é inválido.'
            );
        }

        const createdByType = requestingUserId === null
            ? INVITATION_CREATOR_TYPE.SYSTEM
            : INVITATION_CREATOR_TYPE.ADMINISTRATOR;

        // Validate configuration before starting the transaction.
        const frontendUrl = this.applicationSettings.frontendUrl;
        const expiryHours = this.applicationSettings.invitationExpiryHours;

        const now = new Date();

        const expiresAt = new Date(
            now.getTime() + expiryHours * 60 * 60 * 1000
        );

        const token = crypto.randomBytes(32).toString('hex');

        // Only the hash is stored, so a database leak exposes no usable token.
        const tokenHash = crypto
            .createHash('sha256')
            .update(token)
            .digest('hex');

        const invitation = new Invitation({
            id: this.idGenerator.nextId(),
            userId: user.id,
            email: user.email,
            tokenHash,
            expiresAt,
            createdBy: requestingUserId,
            createdByType,
            status: INVITATION_STATUS.PENDING,
            createdAt: now,
            updatedAt: now
        });

        // In one transaction, so a user never has two pending invitations.

        await this.transactionManager.runInTransaction(async transaction => {
            const transactionDate = new Date();

            await this.invitationRepository.revokePendingByUserId(
                user.id,
                transactionDate,
                transaction
            );

            await this.invitationRepository.create(
                invitation,
                transaction
            );
        });

        // Send the email only after the transaction has committed.
        const activationUrl =
            `${trimCharacter(frontendUrl, '/', { start: false })}` +
            `/activate-account?token=${encodeURIComponent(token)}`;

        try {
            await this.invitationEmailService.sendActivationInvitation({
                email: user.email,
                name: user.name,
                activationUrl,
                expiresAt
            });

            return {
                ...this.toPublicData(invitation),
                emailSent: true,
                message: 'Convite enviado com sucesso.'
            };
        } catch (error) {
            console.error(
                'Erro ao enviar convite de ativação:',
                error
            );

            return {
                ...this.toPublicData(invitation),
                emailSent: false,
                message:
                    'O convite foi criado, mas não foi possível enviar o email.'
            };
        }
    }

    // Returns invitation data without exposing the token or token hash.
    toPublicData(invitation) {
        return {
            id: invitation.id,
            userId: invitation.userId,
            email: invitation.email,
            expiresAt: invitation.expiresAt,
            status: invitation.status,
            createdBy: invitation.createdBy,
            createdByType: invitation.createdByType,
            createdAt: invitation.createdAt,
            updatedAt: invitation.updatedAt,
            usedAt: invitation.usedAt,
            revokedAt: invitation.revokedAt,
            revokedBy: invitation.revokedBy
        };
    }
}

module.exports = CreateInvitationService;
