const test = require('node:test');
const assert = require('node:assert/strict');

const ManageUserRolesService =
    require('../../src/application/user/ManageUserRolesService');

const { ROLES } = require('../../src/domain/user/Role');

function createFakeUser({
    id = '6acfe0373706541a30c88eab',
    roles = [ROLES.CUSTOMER],
    active = true
} = {}) {
    return {
        id,
        email: `${id}@example.com`,
        roles: [...roles],
        active,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01')
    };
}

function createFakeRepository(users = []) {
    return {
        findById: async (id) =>
            users.find(user => user.id === id) || null,

        countActiveUsersWithRoleExcept: async (userId, role) =>
            users.filter(user =>
                user.id !== userId &&
                user.active &&
                user.roles.includes(role)
            ).length,

        updateRoles: async (id, roles) => {
            const user = users.find(user => user.id === id);

            if (!user) {
                return null;
            }

            user.roles = [...roles];
            user.updatedAt = new Date();

            return user;
        }
    };
}

const ADMIN_ID = '6acfe0373706541a30c88eaa';

function createFakeCustomerRepository(userIdsWithRecord = []) {
    const created = [];

    return {
        created,
        findByUserId: async userId =>
            userIdsWithRecord.includes(userId) ||
            created.some(customer => customer.userId === userId)
                ? { userId }
                : null,
        create: async (customer, transaction) => {
            created.push({ ...customer, transaction });
            return customer;
        }
    };
}

function createService(
    userRepository,
    customerRepository = createFakeCustomerRepository()
) {
    return new ManageUserRolesService({
        userRepository,
        customerRepository,
        customerNumberGenerator: { nextCustomerNumber: async () => 'CUS-000001' },
        transactionManager: {
            runInTransaction: work => work('fake-transaction')
        }
    });
}

test('deve exigir um UserRepository', () => {
    assert.throws(
        () => new ManageUserRolesService(),
        /requer um UserRepository/
    );
});

test('deve atribuir roles válidas a um utilizador', async () => {
    const user = createFakeUser();
    const service = createService(createFakeRepository([user]));

    const result = await service.execute(
        user.id,
        [ROLES.CUSTOMER, ROLES.STAFF],
        ADMIN_ID
    );

    assert.deepEqual(result.roles, [ROLES.CUSTOMER, ROLES.STAFF]);
});

test('deve rejeitar um identificador inválido', async () => {
    const service = createService(createFakeRepository());

    await assert.rejects(
        service.execute('id inválido', [ROLES.CUSTOMER], ADMIN_ID),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar uma lista de roles vazia', async () => {
    const user = createFakeUser();
    const service = createService(createFakeRepository([user]));

    await assert.rejects(
        service.execute(user.id, [], ADMIN_ID),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar uma role desconhecida', async () => {
    const user = createFakeUser();
    const service = createService(createFakeRepository([user]));

    await assert.rejects(
        service.execute(user.id, [ROLES.CUSTOMER, 'Employee'], ADMIN_ID),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar roles duplicadas', async () => {
    const user = createFakeUser();
    const service = createService(createFakeRepository([user]));

    await assert.rejects(
        service.execute(user.id, [ROLES.CUSTOMER, ROLES.CUSTOMER], ADMIN_ID),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar um utilizador inexistente', async () => {
    const service = createService(createFakeRepository());

    await assert.rejects(
        service.execute('6acfe0373706541a30c88eac', [ROLES.CUSTOMER], ADMIN_ID),
        error => error.code === 'NOT_FOUND'
    );
});

test('não deve permitir remover a role do último Administrator ativo', async () => {
    const admin = createFakeUser({ id: ADMIN_ID, roles: [ROLES.ADMINISTRATOR] });
    const inactiveAdmin = createFakeUser({
        id: '6acfe0373706541a30c88ead',
        roles: [ROLES.ADMINISTRATOR],
        active: false
    });

    const service = createService(createFakeRepository([admin, inactiveAdmin]));

    await assert.rejects(
        service.execute(admin.id, [ROLES.MANAGER], ADMIN_ID),
        /último Administrator ativo/
    );

    assert.deepEqual(admin.roles, [ROLES.ADMINISTRATOR]);
});

test('deve permitir remover Administrator quando existe outro Administrator ativo', async () => {
    const admin = createFakeUser({ id: ADMIN_ID, roles: [ROLES.ADMINISTRATOR] });
    const otherAdmin = createFakeUser({
        id: '6acfe0373706541a30c88ead',
        roles: [ROLES.ADMINISTRATOR]
    });

    const service = createService(createFakeRepository([admin, otherAdmin]));

    const result = await service.execute(admin.id, [ROLES.MANAGER], otherAdmin.id);

    assert.deepEqual(result.roles, [ROLES.MANAGER]);
});

test('deve permitir remover Manager sem restrição de último Manager', async () => {
    const manager = createFakeUser({ roles: [ROLES.MANAGER] });
    const service = createService(createFakeRepository([manager]));

    const result = await service.execute(manager.id, [ROLES.STAFF], ADMIN_ID);

    assert.deepEqual(result.roles, [ROLES.STAFF]);
});

test('deve criar a ficha de cliente ao acrescentar Customer a um funcionário sem ficha', async () => {
    const staff = createFakeUser({ roles: [ROLES.STAFF] });
    const customers = createFakeCustomerRepository();
    const service = createService(createFakeRepository([staff]), customers);

    const result = await service.execute(
        staff.id,
        [ROLES.STAFF, ROLES.CUSTOMER],
        ADMIN_ID,
        { phoneNumber: '+351912345678' }
    );

    assert.deepEqual(result.roles, [ROLES.STAFF, ROLES.CUSTOMER]);
    assert.equal(customers.created.length, 1);
    assert.equal(customers.created[0].userId, staff.id);
    assert.equal(customers.created[0].transaction, 'fake-transaction');
});

test('deve exigir o telefone ao acrescentar Customer a uma conta sem ficha', async () => {
    const staff = createFakeUser({ roles: [ROLES.STAFF] });
    const customers = createFakeCustomerRepository();
    const service = createService(createFakeRepository([staff]), customers);

    await assert.rejects(
        service.execute(staff.id, [ROLES.STAFF, ROLES.CUSTOMER], ADMIN_ID),
        /telefone/
    );

    assert.deepEqual(staff.roles, [ROLES.STAFF]);
    assert.equal(customers.created.length, 0);
});

test('deve rejeitar um telefone inválido sem alterar as roles', async () => {
    const staff = createFakeUser({ roles: [ROLES.STAFF] });
    const service = createService(createFakeRepository([staff]));

    await assert.rejects(
        service.execute(
            staff.id,
            [ROLES.STAFF, ROLES.CUSTOMER],
            ADMIN_ID,
            { phoneNumber: 'abc' }
        )
    );

    assert.deepEqual(staff.roles, [ROLES.STAFF]);
});

test('não deve criar outra ficha quando a conta já tem uma', async () => {
    const staff = createFakeUser({ roles: [ROLES.STAFF] });
    const customers = createFakeCustomerRepository([staff.id]);
    const service = createService(createFakeRepository([staff]), customers);

    await service.execute(staff.id, [ROLES.STAFF, ROLES.CUSTOMER], ADMIN_ID);

    assert.equal(customers.created.length, 0);
});
