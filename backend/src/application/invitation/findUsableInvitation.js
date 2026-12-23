const crypto = require('crypto');

const {
    INVITATION_STATUS
} = require('../../domain/invitation/Invitation');

const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');
const ConflictError = require('../errors/ConflictError');

const TOKEN_PATTERN = /^[a-fA-F0-9]{64}$/;

// Só a hash é guardada, por isso a comparação é feita com a hash.
function hashInvitationToken(token) {
    if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) {
        throw new ValidationError('Token de convite inválido.');
    }

    return crypto
        .createHash('sha256')
        .update(token.toLowerCase())
        .digest('hex');
}

// AA07: verificações comuns à ativação local e externa.
async function findUsableInvitation(
    tokenHash,
    { invitationRepository, userRepository }
) {
    const invitation =
        await invitationRepository.findByTokenHash(tokenHash);

    if (!invitation) {
        throw new NotFoundError('Convite inválido ou inexistente.');
    }

    if (invitation.status !== INVITATION_STATUS.PENDING) {
        throw new ConflictError('Este convite já não está disponível.');
    }

    const now = new Date();

    // Se o convite expirou, atualiza o seu estado antes de rejeitar.
    if (invitation.isExpired(now)) {
        await invitationRepository.expireById(invitation.id, now);

        throw new ConflictError('O convite expirou.');
    }

    const user = await userRepository.findById(invitation.userId);

    if (!user) {
        throw new NotFoundError('A conta associada ao convite não existe.');
    }

    if (user.active) {
        throw new ConflictError('Esta conta já se encontra ativa.');
    }

    return { invitation, user };
}

module.exports = {
    hashInvitationToken,
    findUsableInvitation
};
