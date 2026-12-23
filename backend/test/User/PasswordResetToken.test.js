const test = require('node:test');
const assert = require('node:assert/strict');

const PasswordResetToken =
    require('../../src/domain/passwordReset/PasswordResetToken');

const DomainValidationError =
    require('../../src/domain/errors/DomainValidationError');

const USER_ID = '6acfe0373706541a30c88eab';
const TOKEN_ID = '6acfe0373706541a30c88eac';
const THIRTY_MINUTES = 30 * 60 * 1000;

function issue(now = new Date()) {
    return PasswordResetToken.issue({
        id: TOKEN_ID,
        userId: USER_ID,
        now,
        validityMs: THIRTY_MINUTES
    });
}

test('AA01 - gera um token aleatório de 256 bits e guarda só a hash', () => {
    const { token, resetToken } = issue();

    assert.match(token, /^[a-f0-9]{64}$/);
    assert.notEqual(resetToken.tokenHash, token);
    assert.equal(resetToken.tokenHash, PasswordResetToken.hash(token));
    assert.equal(Object.values(resetToken).includes(token), false);
});

test('AA01 - cada pedido gera um token diferente', () => {
    assert.notEqual(issue().token, issue().token);
});

test('AA01 - o token fica válido durante o prazo definido', () => {
    const now = new Date('2026-11-17T10:00:00Z');
    const { resetToken } = issue(now);

    assert.equal(
        resetToken.expiresAt.getTime(),
        now.getTime() + THIRTY_MINUTES
    );
    assert.equal(resetToken.isUsable(new Date('2026-11-17T10:29:59Z')), true);
    assert.equal(resetToken.isUsable(new Date('2026-11-17T10:30:00Z')), false);
});

test('AA01 - um token já usado deixa de ser utilizável', () => {
    const now = new Date();
    const { resetToken } = issue(now);

    const used = new PasswordResetToken({
        ...resetToken,
        usedAt: new Date(now.getTime() + 1000)
    });

    assert.equal(used.isUsable(new Date(now.getTime() + 2000)), false);
});

test('AA01 - reconhece o formato de um token', () => {
    assert.equal(PasswordResetToken.isWellFormed('a'.repeat(64)), true);
    assert.equal(PasswordResetToken.isWellFormed('A'.repeat(64)), true);
    assert.equal(PasswordResetToken.isWellFormed('a'.repeat(63)), false);
    assert.equal(PasswordResetToken.isWellFormed('z'.repeat(64)), false);
    assert.equal(PasswordResetToken.isWellFormed(null), false);
});

test('AA01 - rejeita uma validade que não seja positiva', () => {
    assert.throws(
        () => PasswordResetToken.issue({
            id: TOKEN_ID,
            userId: USER_ID,
            validityMs: 0
        }),
        DomainValidationError
    );
});

test('AA01 - rejeita dados inválidos', () => {
    const now = new Date();
    const valid = {
        id: TOKEN_ID,
        userId: USER_ID,
        tokenHash: 'a'.repeat(64),
        createdAt: now,
        expiresAt: new Date(now.getTime() + 1000)
    };

    assert.throws(() => new PasswordResetToken({ ...valid, id: '' }), DomainValidationError);
    assert.throws(() => new PasswordResetToken({ ...valid, userId: null }), DomainValidationError);
    assert.throws(() => new PasswordResetToken({ ...valid, tokenHash: 'abc' }), DomainValidationError);
    assert.throws(() => new PasswordResetToken({ ...valid, expiresAt: now }), DomainValidationError);
    assert.throws(() => new PasswordResetToken({ ...valid, usedAt: 'ontem' }), DomainValidationError);
});
