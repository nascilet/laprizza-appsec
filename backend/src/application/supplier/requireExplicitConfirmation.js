const ValidationError = require('../errors/ValidationError');

// WEB07: supplier data is saved only after the Manager explicitly confirms it.
function requireExplicitConfirmation(confirmed) {
    if (confirmed !== true) {
        throw new ValidationError(
            'O cenário de fornecedores tem de ser explicitamente confirmado antes de ser guardado.'
        );
    }
}

function requireConfirmingUser(userId) {
    if (typeof userId !== 'string' || !userId.trim()) {
        throw new ValidationError('A confirmação tem de identificar o utilizador responsável.');
    }
}

module.exports = {
    requireExplicitConfirmation,
    requireConfirmingUser
};
