'use strict';

const DomainValidationError = require('../errors/DomainValidationError');

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 64;

// O bcrypt só usa os primeiros 72 bytes da password.
const PASSWORD_MAX_BYTES = 72;


function findPasswordProblem(password, { email = null } = {}) {
    if (typeof password !== 'string') {
        return 'A password é obrigatória.';
    }

    const length = [...password].length;

    if (length < PASSWORD_MIN_LENGTH) {
        return `A password tem de ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
    }

    if (
        length > PASSWORD_MAX_LENGTH ||
        Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES
    ) {
        return `A password não pode ter mais de ${PASSWORD_MAX_LENGTH} caracteres.`;
    }

    if (!password.trim()) {
        return 'A password não pode ser composta apenas por espaços.';
    }

    if (
        typeof email === 'string' &&
        email.trim() &&
        password.trim().toLowerCase() === email.trim().toLowerCase()
    ) {
        return 'A password não pode ser igual ao email.';
    }

    return null;
}

function assertValidPassword(password, options = {}) {
    const problem = findPasswordProblem(password, options);

    if (problem) {
        throw new DomainValidationError(problem);
    }
}

module.exports = {
    PASSWORD_MIN_LENGTH,
    PASSWORD_MAX_LENGTH,
    PASSWORD_MAX_BYTES,
    findPasswordProblem,
    assertValidPassword
};