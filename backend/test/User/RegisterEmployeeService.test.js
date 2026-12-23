const test = require('node:test');
const assert = require('node:assert/strict');

const RegisterEmployeeService =
    require('../../src/application/user/RegisterEmployeeService');

const { ROLES } =
    require('../../src/domain/user/Role');

test('deve registar um utilizador inativo com a role Staff', async () => {
    let receivedData;

    const fakeRegisterUserService = {
        execute: async (data) => {
            receivedData = data;

            return {
                id: '6acfe0373706541a30c88eab',
                email: data.email,
                roles: [data.role],
                active: data.active
            };
        }
    };

    const service = new RegisterEmployeeService(fakeRegisterUserService);

    const result = await service.execute({
        name: 'Ana Staff',
        email: 'employee@example.com',
        password: 'Password123!'
    });

    assert.deepEqual(receivedData, {
        name: 'Ana Staff',
        email: 'employee@example.com',
        password: 'Password123!',
        role: ROLES.STAFF,
        active: false
    });

    assert.deepEqual(result.roles, [ROLES.STAFF]);
});

test('deve exigir RegisterUserService', () => {
    assert.throws(
        () => new RegisterEmployeeService(),
        /requer RegisterUserService/
    );
});
