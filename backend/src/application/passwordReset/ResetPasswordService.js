'use strict';


const PasswordResetToken =
    require('../../domain/passwordReset/PasswordResetToken');

const { assertValidPassword } =
    require('../../domain/user/PasswordPolicy');

const ValidationError = require('../errors/ValidationError');

const INVALID_LINK_MESSAGE =
    'O link de recuperação é inválido, já foi usado ou expirou.';

class ResetPasswordService {
    constructor({
        userRepository,
        passwordResetTokenRepository,
        loginAttemptRepository,
        passwordHasher,
        transactionManager
    }) {
        if (
            !userRepository ||
            !passwordResetTokenRepository ||
            !loginAttemptRepository ||
            !passwordHasher ||
            !transactionManager
        ) {
            throw new Error(
                'ResetPasswordService requer UserRepository, ' +
                'PasswordResetTokenRepository, LoginAttemptRepository, ' +
                'PasswordHasher e TransactionManager.'
            );
        }

        this.userRepository = userRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.loginAttemptRepository = loginAttemptRepository;
        this.passwordHasher = passwordHasher;
        this.transactionManager = transactionManager;
    }

    async execute({ token, newPassword }) {
        if (!PasswordResetToken.isWellFormed(token)) {
            throw new ValidationError(INVALID_LINK_MESSAGE);
        }

        const tokenHash = PasswordResetToken.hash(token.toLowerCase());

        const resetToken =
            await this.passwordResetTokenRepository.findByTokenHash(
                tokenHash
            );

        if (!resetToken || !resetToken.isUsable(new Date())) {
            throw new ValidationError(INVALID_LINK_MESSAGE);
        }

        const user = await this.userRepository.findById(
            resetToken.userId
        );

        if (!user || !user.active) {
            throw new ValidationError(INVALID_LINK_MESSAGE);
        }

        assertValidPassword(newPassword, { email: user.email });

        const passwordHash = await this.passwordHasher.hash(newPassword);


        await this.transactionManager.runInTransaction(async transaction => {
            const consumed =
                await this.passwordResetTokenRepository.consumeIfUsable(
                    tokenHash,
                    new Date(),
                    transaction
                );

            if (!consumed) {
                throw new ValidationError(INVALID_LINK_MESSAGE);
            }

            const updatedUser =
                await this.userRepository.updatePasswordIfActive(
                    user.id,
                    passwordHash,
                    transaction
                );

            if (!updatedUser) {
                throw new ValidationError(INVALID_LINK_MESSAGE);
            }

            await this.passwordResetTokenRepository.deleteUnusedByUserId(
                user.id,
                transaction
            );
        });

        await this.loginAttemptRepository.reset(user.email);

        return {
            message: 'A password foi alterada. Já podes iniciar sessão.'
        };
    }
}

module.exports = ResetPasswordService;
