const test = require('node:test');
const assert = require('node:assert/strict');

const { BcryptPasswordHasher } = require('../helpers/ports');
const bcrypt = require('bcryptjs');

const LoginUserService =
    require('../../src/application/user/LoginUserService');

const {
    MAX_FAILED_ATTEMPTS
} = require('../../src/domain/user/LoginThrottlePolicy');

function createFakeRepository(user) {
    return {
        findByEmailWithPassword: async (email) => {
            if (!user || email !== user.email) {
                return null;
            }

            return {
                id: user.id,
                email: user.email,
                passwordHash: user.passwordHash,
                roles: user.roles,
                active: user.active
            };
        }
    };
}

// Repositório em memória com o mesmo comportamento do MongoDB.
function createFakeAttemptRepository() {
    const attempts = new Map();

    return {
        attempts,

        findByIdentifier: async (identifier, now) => {
            const attempt = attempts.get(identifier);

            return attempt && attempt.expiresAt > now
                ? { ...attempt }
                : null;
        },

        registerFailure: async (identifier, now, windowMs) => {
            const current = attempts.get(identifier);
            const failedCount =
                current && current.expiresAt > now
                    ? current.failedCount + 1
                    : 1;

            const attempt = {
                identifier,
                failedCount,
                lastFailedAt: now,
                lockedUntil: current?.lockedUntil ?? null,
                expiresAt: new Date(now.getTime() + windowMs)
            };

            attempts.set(identifier, attempt);

            return { ...attempt };
        },

        lock: async (identifier, lockedUntil) => {
            const attempt = attempts.get(identifier);

            attempts.set(identifier, {
                ...attempt,
                failedCount: 0,
                lockedUntil,
                expiresAt: lockedUntil
            });
        },

        reset: async (identifier) => {
            attempts.delete(identifier);
        }
    };
}

async function createTestUser(overrides = {}) {
    const passwordHash = await bcrypt.hash('Pizza123!', 4);

    return {
        id: '6acfe0373706541a30c88eab',
        email: 'rita@example.com',
        passwordHash,
        roles: ['Customer'],
        active: true,
        ...overrides
    };
}

function createService(user, attemptRepository = createFakeAttemptRepository()) {
    return new LoginUserService({
        userRepository: createFakeRepository(user),
        loginAttemptRepository: attemptRepository,
        passwordHasher: new BcryptPasswordHasher()
    });
}

async function failLogin(service, email, password = 'PasswordErrada!') {
    await assert.rejects(
        service.execute({ email, password })
    );
}

test('deve exigir os dois repositórios', () => {
    assert.throws(
        () => new LoginUserService({ userRepository: createFakeRepository(null) }),
        /LoginAttemptRepository/
    );
});

test('deve iniciar sessão com credenciais válidas', async () => {
    const user = await createTestUser();
    const service = createService(user);

    const result = await service.execute({
        email: 'rita@example.com',
        password: 'Pizza123!'
    });

    assert.deepEqual(result, {
        id: '6acfe0373706541a30c88eab',
        roles: ['Customer']
    });
});

test('deve normalizar o email para minúsculas', async () => {
    const user = await createTestUser();
    const service = createService(user);

    const result = await service.execute({
        email: '  RITA@EXAMPLE.COM  ',
        password: 'Pizza123!'
    });

    assert.equal(result.id, user.id);
});

test('não deve devolver a hash da password', async () => {
    const user = await createTestUser();
    const service = createService(user);

    const result = await service.execute({
        email: 'rita@example.com',
        password: 'Pizza123!'
    });

    assert.equal(Object.hasOwn(result, 'passwordHash'), false);
});

test('deve rejeitar campos obrigatórios em falta', async () => {
    const service = createService(null);

    await assert.rejects(
        service.execute({
            email: '',
            password: 'Pizza123!'
        }),
        /Email ou password inválidos/
    );
});

test('AA01 - email inexistente e password errada dão a mesma mensagem', async () => {
    const user = await createTestUser();
    const service = createService(user);

    const unknownEmail = await service
        .execute({ email: 'outro@example.com', password: 'Pizza123!' })
        .catch(error => error);

    const wrongPassword = await service
        .execute({ email: 'rita@example.com', password: 'PasswordErrada!' })
        .catch(error => error);

    assert.match(unknownEmail.message, /Email ou password inválidos/);
    assert.equal(unknownEmail.message, wrongPassword.message);
    assert.equal(unknownEmail.code, 'UNAUTHENTICATED');
    assert.equal(unknownEmail.code, wrongPassword.code);
});

test('AA01 - uma conta sem password local (só Google) não entra com password', async () => {
    const user = await createTestUser({ passwordHash: undefined });
    const service = createService(user);

    await assert.rejects(
        service.execute({ email: 'rita@example.com', password: 'Pizza123!' }),
        /Email ou password inválidos/
    );
});

test('AA01 - cada falha é registada para o email normalizado', async () => {
    const user = await createTestUser();
    const attempts = createFakeAttemptRepository();
    const service = createService(user, attempts);

    await failLogin(service, ' RITA@example.com ');
    await failLogin(service, 'rita@example.com');

    assert.equal(attempts.attempts.get('rita@example.com').failedCount, 2);
});

test('AA01 - bloqueia o email depois de várias falhas seguidas (429)', async () => {
    const user = await createTestUser();
    const service = createService(user);

    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
        await failLogin(service, 'rita@example.com');
    }

    await assert.rejects(
        service.execute({ email: 'rita@example.com', password: 'Pizza123!' }),
        error =>
            error.code === 'TOO_MANY_REQUESTS' &&
            error.retryAfterSeconds > 0 &&
            /Demasiadas tentativas/.test(error.message)
    );
});

test('AA01 - um email inexistente também é bloqueado (não revela se existe)', async () => {
    const service = createService(null);

    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
        await failLogin(service, 'ninguem@example.com');
    }

    await assert.rejects(
        service.execute({ email: 'ninguem@example.com', password: 'Pizza123!' }),
        error => error.code === 'TOO_MANY_REQUESTS'
    );
});

test('AA01 - o bloqueio de um email não afeta outros emails', async () => {
    const user = await createTestUser();
    const service = createService(user);

    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
        await failLogin(service, 'outro@example.com');
    }

    const result = await service.execute({
        email: 'rita@example.com',
        password: 'Pizza123!'
    });

    assert.equal(result.id, user.id);
});

test('AA01 - um login certo apaga as falhas anteriores', async () => {
    const user = await createTestUser();
    const attempts = createFakeAttemptRepository();
    const service = createService(user, attempts);

    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
        await failLogin(service, 'rita@example.com');
    }

    await service.execute({ email: 'rita@example.com', password: 'Pizza123!' });

    assert.equal(attempts.attempts.has('rita@example.com'), false);

    await failLogin(service, 'rita@example.com');
    assert.equal(attempts.attempts.get('rita@example.com').failedCount, 1);
});

test('AA01 - o bloqueio termina quando o prazo passa', async () => {
    const user = await createTestUser();
    const attempts = createFakeAttemptRepository();
    const service = createService(user, attempts);

    attempts.attempts.set('rita@example.com', {
        identifier: 'rita@example.com',
        failedCount: 0,
        lastFailedAt: new Date(Date.now() - 20 * 60 * 1000),
        lockedUntil: new Date(Date.now() - 1000),
        expiresAt: new Date(Date.now() + 60 * 1000)
    });

    const result = await service.execute({
        email: 'rita@example.com',
        password: 'Pizza123!'
    });

    assert.equal(result.id, user.id);
});

test('deve negar o acesso a um utilizador inativo com 403', async () => {
    const user = await createTestUser({
        active: false
    });

    const service = createService(user);

    await assert.rejects(
        service.execute({
            email: 'rita@example.com',
            password: 'Pizza123!'
        }),
        error =>
            error.code === 'FORBIDDEN' &&
            /Acesso negado/.test(error.message)
    );
});

test('AA03 - deve negar o acesso a um utilizador sem roles com 403', async () => {
    const user = await createTestUser({
        roles: []
    });

    const service = createService(user);

    await assert.rejects(
        service.execute({
            email: 'rita@example.com',
            password: 'Pizza123!'
        }),
        error =>
            error.code === 'FORBIDDEN' &&
            /Acesso negado/.test(error.message)
    );
});

test('AA03 - não revela o estado da conta quando a password está errada', async () => {
    const user = await createTestUser({
        active: false,
        roles: []
    });

    const service = createService(user);

    await assert.rejects(
        service.execute({
            email: 'rita@example.com',
            password: 'PasswordErrada!'
        }),
        error =>
            error.code === 'UNAUTHENTICATED' &&
            /Email ou password inválidos/.test(error.message)
    );
});
