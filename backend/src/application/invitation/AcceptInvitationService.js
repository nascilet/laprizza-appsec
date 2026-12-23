
const ConflictError = require('../errors/ConflictError');
const { assertValidPassword } = require('../../domain/user/PasswordPolicy');

const {
    hashInvitationToken,
    findUsableInvitation
} = require('./findUsableInvitation');

class AcceptInvitationService {
    constructor({
        invitationRepository,
        userRepository,
        passwordHasher,
        transactionManager
    }) {
        if (
            !invitationRepository ||
            !userRepository ||
            !passwordHasher ||
            !transactionManager
        ) {
            throw new Error(
                'AcceptInvitationService requer InvitationRepository, ' +
                'UserRepository, PasswordHasher e TransactionManager.'
            );
        }

        this.invitationRepository = invitationRepository;
        this.userRepository = userRepository;
        this.passwordHasher = passwordHasher;
        this.transactionManager = transactionManager;
    }

    // AA07: a conta local já tem password do registo, por isso definir outra é opcional.
    async execute({ token, password } = {}) {
        const tokenHash = hashInvitationToken(token);

        const { user } = await findUsableInvitation(tokenHash, {
            invitationRepository: this.invitationRepository,
            userRepository: this.userRepository
        });

        if (user.externalOnly) {
            throw new ConflictError(
                'Esta conta tem de ser ativada através do Google.'
            );
        }

        let passwordHash = null;

        if (password !== undefined) {
            assertValidPassword(password, { email: user.email });
            passwordHash = await this.passwordHasher.hash(password);
        }

        let activatedUser = null;

        await this.transactionManager.runInTransaction(async transaction => {
            const transactionDate = new Date();

            const consumedInvitation =
                await this.invitationRepository.consumePendingByTokenHash(
                    tokenHash,
                    transactionDate,
                    transaction
                );

            if (!consumedInvitation) {
                throw new ConflictError(
                    'O convite já foi utilizado, revogado ou expirou.'
                );
            }

            activatedUser =
                await this.userRepository.activateIfInactive(
                    user.id,
                    transactionDate,
                    transaction,
                    { passwordHash }
                );

            if (!activatedUser) {
                throw new ConflictError(
                    'Não foi possível ativar a conta. ' +
                    'A conta já está ativa ou deixou de existir.'
                );
            }
        });

        return {
            userId: activatedUser.id,
            email: activatedUser.email,
            active: activatedUser.active
        };
    }
}

module.exports = AcceptInvitationService;
