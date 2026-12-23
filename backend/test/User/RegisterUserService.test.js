const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const RegisterUserService =
    require('../../src/application/user/RegisterUserService');

const { ROLES } =
    require('../../src/domain/user/Role');

const {
    BcryptPasswordHasher,
    UuidIdGenerator
} = require('../helpers/ports');

function createFakeRepository({ existingEmails = [] } = {}) {
    let savedData = null;

    return {
        findByEmail: async (email) =>
            existingEmails.includes(email) ? { id: 'existing', email } : null,

        create: async (data) => {
            savedData = data;

            return {
                ...data,
                createdAt: new Date('2026-01-01')
            };
        },

        getSavedData: () => savedData
    };
}

function createService(userRepository, createInvitationService = null) {
    return new RegisterUserService({
        userRepository,
        passwordHasher: new BcryptPasswordHasher(),
        idGenerator: new UuidIdGenerator(),
        createInvitationService
    });
}

function validInput(overrides = {}) {
    return {
        name: 'Rita Oliveira',
        email: 'rita@example.com',
        password: 'Pizza123!',
        role: ROLES.CUSTOMER,
        active: true,
        ...overrides
    };
}

test('deve registar um utilizador ativo com dados válidos', async () => {
    const service = createService(createFakeRepository());

    const result = await service.execute(validInput());

    assert.match(result.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(result.name, 'Rita Oliveira');
    assert.equal(result.email, 'rita@example.com');
    assert.deepEqual(result.roles, [ROLES.CUSTOMER]);
    assert.equal(result.active, true);
    assert.ok(result.activatedAt instanceof Date);
    assert.ok(result.createdAt instanceof Date);
    assert.equal(result.invitation, null);
});

test('deve registar um utilizador inativo sem data de ativação', async () => {
    const service = createService(createFakeRepository());

    const result = await service.execute(validInput({ active: false }));

    assert.equal(result.active, false);
    assert.equal(result.activatedAt, null);
});

test('deve normalizar o email para minúsculas', async () => {
    const service = createService(createFakeRepository());

    const result = await service.execute(
        validInput({ email: ' RITA@EXAMPLE.COM ' })
    );

    assert.equal(result.email, 'rita@example.com');
});

test('deve exigir o estado inicial da conta', async () => {
    const service = createService(createFakeRepository());

    await assert.rejects(
        service.execute(validInput({ active: undefined })),
        /estado inicial da conta/
    );
});

test('deve rejeitar uma password com menos de 8 caracteres', async () => {
    const service = createService(createFakeRepository());

    await assert.rejects(
        service.execute(validInput({ password: 'abc123' })),
        /password tem de ter pelo menos 8 caracteres/
    );
});

test('deve rejeitar uma role inválida', async () => {
    const service = createService(createFakeRepository());

    await assert.rejects(
        service.execute(validInput({ role: 'Admin' })),
        /role indicada é inválida/
    );
});

test('deve rejeitar um email já registado com conflito', async () => {
    const service = createService(createFakeRepository({ existingEmails: ['rita@example.com'] }));

    await assert.rejects(
        service.execute(validInput()),
        error => error.code === 'CONFLICT'
    );
});

test('não deve enviar convite para uma conta ativa', async () => {
    const service = createService(
        createFakeRepository(),
        { createForUser: async () => ({}) }
    );

    await assert.rejects(
        service.execute(validInput({ sendActivationInvitation: true })),
        /convite para uma conta ativa/
    );
});

test('deve criar o convite de ativação quando pedido', async () => {
    const invited = [];

    const service = createService(
        createFakeRepository(),
        {
            createForUser: async (user) => {
                invited.push(user.email);

                return {
                    emailSent: true,
                    message: 'ok',
                    expiresAt: new Date('2026-01-02')
                };
            }
        }
    );

    const result = await service.execute(
        validInput({ active: false, sendActivationInvitation: true })
    );

    assert.deepEqual(invited, ['rita@example.com']);
    assert.equal(result.invitation.emailSent, true);
});

test('deve guardar um hash e não a password original', async () => {
    const repository = createFakeRepository();
    const service = createService(repository);

    await service.execute(validInput());

    const savedData = repository.getSavedData();

    assert.notEqual(savedData.passwordHash, 'Pizza123!');
    assert.equal(
        await bcrypt.compare('Pizza123!', savedData.passwordHash),
        true
    );
});

test('não deve devolver o hash da password', async () => {
    const service = createService(createFakeRepository());

    const result = await service.execute(validInput());

    assert.equal(Object.hasOwn(result, 'passwordHash'), false);
    assert.equal(Object.hasOwn(result, 'password'), false);
});
