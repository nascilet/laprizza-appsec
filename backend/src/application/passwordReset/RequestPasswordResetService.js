'use strict';


const PasswordResetToken =
    require('../../domain/passwordReset/PasswordResetToken');

const RESEND_COOLDOWN_MS = 60 * 1000;

class RequestPasswordResetService {
    constructor({
        userRepository,
        passwordResetTokenRepository,
        passwordResetEmailService,
        idGenerator,
        transactionManager,
        applicationSettings
    }) {
        if (
            !userRepository ||
            !passwordResetTokenRepository ||
            !passwordResetEmailService ||
            !idGenerator ||
            !transactionManager ||
            !applicationSettings
        ) {
            throw new Error(
                'RequestPasswordResetService requer UserRepository, ' +
                'PasswordResetTokenRepository, PasswordResetEmailService, ' +
                'IdGenerator, TransactionManager e ApplicationSettings.'
            );
        }

        // Read at construction so that a missing configuration fails at startup.
        const frontendUrl = applicationSettings.frontendUrl;
        const expiryMinutes = applicationSettings.passwordResetExpiryMinutes;

        this.userRepository = userRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.passwordResetEmailService = passwordResetEmailService;
        this.idGenerator = idGenerator;
        this.transactionManager = transactionManager;
        this.frontendUrl = frontendUrl;
        this.validityMs = expiryMinutes * 60 * 1000;
    }

    async execute({ email }) {
        if (typeof email !== 'string' || !email.trim()) {
            return;
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user =
            await this.userRepository.findByEmailWithPassword(
                normalizedEmail
            );


        if (!user || !user.active || !user.passwordHash) {
            return;
        }

        const now = new Date();

        const latest =
            await this.passwordResetTokenRepository.findLatestByUserId(
                user.id
            );

        if (
            latest &&
            latest.isUsable(now) &&
            now.getTime() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS
        ) {
            return;
        }

        const { token, resetToken } = PasswordResetToken.issue({
            id: this.idGenerator.nextId(),
            userId: user.id,
            now,
            validityMs: this.validityMs
        });


        await this.transactionManager.runInTransaction(async transaction => {
            await this.passwordResetTokenRepository.deleteUnusedByUserId(
                user.id,
                transaction
            );

            await this.passwordResetTokenRepository.create(
                resetToken,
                transaction
            );
        });

        const resetUrl =
            `${this.frontendUrl}/reset-password` +
            `?token=${encodeURIComponent(token)}`;


        this.passwordResetEmailService
            .sendPasswordResetLink({
                email: user.email,
                name: user.name,
                resetUrl,
                expiresAt: resetToken.expiresAt
            })
            .catch(error => {
                console.error(
                    'Erro ao enviar o email de recuperação de password:',
                    error.message
                );
            });
    }
}

module.exports = RequestPasswordResetService;
