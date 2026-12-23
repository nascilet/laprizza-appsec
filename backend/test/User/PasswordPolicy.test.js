const test = require('node:test');
const assert = require('node:assert/strict');

const {
    PASSWORD_MIN_LENGTH,
    PASSWORD_MAX_LENGTH,
    findPasswordProblem,
    assertValidPassword
} = require('../../src/domain/user/PasswordPolicy');

const DomainValidationError =
    require('../../src/domain/errors/DomainValidationError');

test('AA01 - aceita uma password que cumpre as regras', () => {
    assert.equal(findPasswordProblem('Forno a lenha 2026'), null);
    assert.doesNotThrow(() => assertValidPassword('Margherita#77'));
});

test('AA01 - aceita exatamente o comprimento mínimo e o máximo', () => {
    assert.equal(findPasswordProblem('a'.repeat(PASSWORD_MIN_LENGTH - 1) + 'Z'), null);
    assert.equal(findPasswordProblem('b'.repeat(PASSWORD_MAX_LENGTH)), null);
});

test('AA01 - rejeita uma password curta', () => {
    assert.match(
        findPasswordProblem('abc123'),
        /pelo menos 8 caracteres/
    );
});

test('AA01 - rejeita uma password demasiado longa', () => {
    assert.match(
        findPasswordProblem('x'.repeat(PASSWORD_MAX_LENGTH + 1)),
        /mais de 64 caracteres/
    );
});

test('AA01 - rejeita passwords com mais de 72 bytes (limite do bcrypt)', () => {
    // 40 caracteres, mas 80 bytes em UTF-8.
    assert.match(
        findPasswordProblem('é'.repeat(40)),
        /mais de 64 caracteres/
    );
});

test('AA01 - rejeita uma password só com espaços', () => {
    assert.match(
        findPasswordProblem('          '),
        /apenas por espaços/
    );
});

test('AA01 - rejeita uma password igual ao email', () => {
    assert.match(
        findPasswordProblem('Rita@Example.com', { email: 'rita@example.com' }),
        /igual ao email/
    );
});

test('AA01 - rejeita valores que não são texto', () => {
    assert.match(findPasswordProblem(undefined), /obrigatória/);
    assert.match(findPasswordProblem(12345678), /obrigatória/);
});

test('AA01 - assertValidPassword lança um erro de validação (400)', () => {
    assert.throws(
        () => assertValidPassword('curta'),
        DomainValidationError
    );
});