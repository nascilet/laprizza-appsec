const test = require('node:test');
const assert = require('node:assert/strict');

const RegisterManagerService =
    require('../../src/application/user/RegisterManagerService');

const RegisterAdministratorService =
    require('../../src/application/user/RegisterAdministratorService');

const { ROLES } =
    require('../../src/domain/user/Role');

function fakeRegisterUserService() {
    const calls = [];

    return {
        calls,
        execute: async (data) => {
            calls.push(data);

            return {
                id: '6acfe0373706541a30c88eab',
                email: data.email,
                roles: [data.role],
                active: data.active
            };
        }
    };
}

test('deve registar um utilizador inativo com a role Manager', async () => {
    const registerUserService = fakeRegisterUserService();
    const service = new RegisterManagerService(registerUserService);

    const result = await service.execute({
        name: 'Maria Manager',
        email: 'manager@example.com',
        password: 'Password123!'
    });

    assert.deepEqual(registerUserService.calls, [{
        name: 'Maria Manager',
        email: 'manager@example.com',
        password: 'Password123!',
        role: ROLES.MANAGER,
        active: false
    }]);

    assert.deepEqual(result.roles, [ROLES.MANAGER]);
});

test('deve registar um utilizador inativo com a role Administrator', async () => {
    const registerUserService = fakeRegisterUserService();
    const service = new RegisterAdministratorService(registerUserService);

    const result = await service.execute({
        name: 'Alex Admin',
        email: 'admin@example.com',
        password: 'Password123!'
    });

    assert.equal(registerUserService.calls[0].role, ROLES.ADMINISTRATOR);
    assert.equal(registerUserService.calls[0].active, false);
    assert.deepEqual(result.roles, [ROLES.ADMINISTRATOR]);
});

test('deve exigir RegisterUserService', () => {
    assert.throws(
        () => new RegisterManagerService(),
        /RegisterManagerService requer RegisterUserService/
    );
});
