const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../src/domain/user/User');
const { ROLES } = require('../../src/domain/user/Role');

const ACTIVATED_AT = new Date('2026-01-01T10:00:00.000Z');

function createValidUser(overrides = {}) {
    return new User({
        id: 'user-001',
        name: 'Rita Oliveira',
        email: 'rita@example.com',
        passwordHash: 'hash-de-teste',
        roles: [ROLES.CUSTOMER],
        active: true,
        activatedAt: ACTIVATED_AT,
        createdAt: ACTIVATED_AT,
        updatedAt: ACTIVATED_AT,
        ...overrides
    });
}

test('deve criar um User com dados válidos', () => {
    const user = createValidUser();

    assert.equal(user.id, 'user-001');
    assert.equal(user.name, 'Rita Oliveira');
    assert.equal(user.email, 'rita@example.com');
    assert.deepEqual(user.roles, ['Customer']);
    assert.equal(user.active, true);
    assert.deepEqual(user.activatedAt, ACTIVATED_AT);
});

test('deve normalizar o email para minúsculas', () => {
    const user = createValidUser({ email: ' RITA@EXAMPLE.COM ' });

    assert.equal(user.email, 'rita@example.com');
});

test('deve rejeitar um User sem nome', () => {
    assert.throws(
        () => createValidUser({ name: '   ' }),
        /nome do utilizador é obrigatório/
    );
});

test('deve rejeitar um email inválido', () => {
    assert.throws(
        () => createValidUser({ email: 'email-invalido' }),
        /email é inválido/
    );
});

test('deve rejeitar um passwordHash vazio', () => {
    assert.throws(
        () => createValidUser({ passwordHash: '' }),
        /passwordHash é obrigatório/
    );
});

// AA03: uma conta pode existir sem roles ativas (ex.: Customer revogado);
// o acesso é então negado pela autorização, não pela entidade.
test('deve aceitar um User sem roles ativas', () => {
    const user = createValidUser({ roles: [] });

    assert.deepEqual(user.roles, []);
});

test('deve rejeitar roles que não sejam um array', () => {
    assert.throws(
        () => createValidUser({ roles: 'Customer' }),
        /array/
    );
});

test('deve rejeitar uma role desconhecida', () => {
    assert.throws(
        () => createValidUser({ roles: ['Chef'] }),
        /role inválida/
    );
});

test('deve rejeitar roles duplicadas', () => {
    assert.throws(
        () => createValidUser({ roles: ['Customer', 'Customer'] }),
        /roles duplicadas/
    );
});

test('deve criar um User inativo sem data de ativação', () => {
    const user = createValidUser({ active: false, activatedAt: null });

    assert.equal(user.active, false);
    assert.equal(user.activatedAt, null);
});

test('deve rejeitar uma conta ativa sem data de ativação', () => {
    assert.throws(
        () => createValidUser({ activatedAt: null }),
        /data de ativação/
    );
});

test('deve rejeitar um estado active não booleano', () => {
    assert.throws(
        () => createValidUser({ active: 'true' }),
        /booleano/
    );
});

test('a ativação define a data de ativação apenas uma vez', () => {
    const user = createValidUser({ active: false, activatedAt: null });
    const first = new Date('2026-02-01T10:00:00.000Z');
    const second = new Date('2026-03-01T10:00:00.000Z');

    user.activate(first);
    user.deactivate(second);
    user.activate(second);

    assert.equal(user.active, true);
    assert.deepEqual(user.activatedAt, first);
});

test('deve adicionar e remover roles sem duplicar', () => {
    const user = createValidUser();

    user.addRole(ROLES.STAFF);
    user.addRole(ROLES.STAFF);
    assert.deepEqual(user.roles, ['Customer', 'Staff']);

    user.removeRole(ROLES.CUSTOMER);
    assert.deepEqual(user.roles, ['Staff']);
    assert.equal(user.hasRole(ROLES.CUSTOMER), false);
});

test('AA02 - aceita uma conta externa sem password local', () => {
    const user = createValidUser({
        passwordHash: undefined,
        externalOnly: true,
        active: false,
        activatedAt: null
    });

    assert.equal(user.externalOnly, true);
    assert.equal(user.passwordHash, null);
});

test('AA02 - rejeita uma conta externa com password local', () => {
    assert.throws(
        () => createValidUser({ externalOnly: true }),
        /conta externa não pode ter password/
    );
});

// WEB02: the user changes the name they go by; the email never changes here.
test('deve mudar o nome, sem espaços nas pontas, mantendo o email', () => {
    const user = createValidUser();
    const date = new Date('2026-12-15T10:00:00.000Z');

    user.rename('  Rita M. Oliveira  ', date);

    assert.equal(user.name, 'Rita M. Oliveira');
    assert.equal(user.email, 'rita@example.com');
    assert.deepEqual(user.updatedAt, date);
});

test('não deve aceitar um nome vazio, como no registo', () => {
    const user = createValidUser();

    assert.throws(() => user.rename('   '), /nome do utilizador é obrigatório/);
    assert.throws(() => User.normalizeName(undefined), /nome do utilizador é obrigatório/);
    assert.equal(user.name, 'Rita Oliveira');
});
