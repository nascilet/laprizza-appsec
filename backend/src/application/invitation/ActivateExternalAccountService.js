
const ConflictError = require('../errors/ConflictError');

const {
    hashInvitationToken,
    findUsableInvitation
} = require('./findUsableInvitation');

const IDENTITY_MISMATCH = 'identity_mismatch';

function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

// AA07: só ativa depois de o fornecedor confirmar a identidade convidada.
class ActivateExternalAccountService {
    constructor({
        invitationRepository,
        userRepository,
        externalIdentityRepository,
        externalIdentityProvider,
        transactionManager
    }) {
        if (
            !invitationRepository ||
            !userRepository ||
            !externalIdentityRepository ||
            !externalIdentityProvider ||
            !transactionManager
        ) {
            throw new Error(
                'ActivateExternalAccountService requer InvitationRepository, ' +
                'UserRepository, ExternalIdentityRepository, ' +
                'ExternalIdentityProvider e TransactionManager.'
            );
        }

        this.invitationRepository = invitationRepository;
        this.userRepository = userRepository;
        this.externalIdentityRepository = externalIdentityRepository;
        this.externalIdentityProvider = externalIdentityProvider;
        this.transactionManager = transactionManager;
    }

    async findExternalInvitation(tokenHash) {
        const result = await findUsableInvitation(tokenHash, {
            invitationRepository: this.invitationRepository,
            userRepository: this.userRepository
        });

        if (!result.user.externalOnly) {
            throw new ConflictError(
                'Esta conta é local: ativa-a diretamente com o convite.'
            );
        }

        return result;
    }

    // O convite só é consumido em complete(); a hash do token fica no cookie
    // selado do fluxo OpenID Connect.
    async prepare(token) {
        const tokenHash = hashInvitationToken(token);

        await this.findExternalInvitation(tokenHash);

        return tokenHash;
    }

    async complete(tokenHash, identity) {
        const { invitation, user } =
            await this.findExternalInvitation(tokenHash);

        const linked = await this.externalIdentityRepository.findByUserId(
            user.id,
            this.externalIdentityProvider.name
        );

        const sameIdentity =
            linked &&
            identity &&
            linked.issuer === identity.issuer &&
            linked.subject === identity.subject;

        const sameRecipient =
            identity &&
            normalizeEmail(identity.email) ===
                normalizeEmail(invitation.email);

        if (!sameIdentity || !sameRecipient) {
            const error = new ConflictError(
                'A identidade Google não corresponde ao destinatário do convite.'
            );
            error.reason = IDENTITY_MISMATCH;
            throw error;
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
                    transaction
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

ActivateExternalAccountService.IDENTITY_MISMATCH = IDENTITY_MISMATCH;

module.exports = ActivateExternalAccountService;
