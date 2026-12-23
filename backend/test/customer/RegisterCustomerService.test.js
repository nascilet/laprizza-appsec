const test = require('node:test');
const assert = require('node:assert/strict');


const RegisterCustomerService =
    require('../../src/application/customer/RegisterCustomerService');

const { ROLES } = require('../../src/domain/user/Role');

const FakeCustomerRepository = require('../helpers/FakeCustomerRepository');

const USER_ID = '6acfe0373706541a30c88eab';

function fakeUserRepository(users) {
    return {
        async findById(id) {
            return users.find(user => user.id === id) ?? null;
        }
    };
}

function createService({
    users = [{ id: USER_ID, roles: [ROLES.CUSTOMER] }]
} = {}) {
    const repository = new FakeCustomerRepository();

    return {
        repository,
        service: new RegisterCustomerService({
            customerRepository: repository,
            userRepository: fakeUserRepository(users),
            customerNumberGenerator: { nextCustomerNumber: async () => 'CUS-000001' }
        })
    };
}

test('deve exigir CustomerRepository, UserRepository e CustomerNumberGenerator', () => {
    assert.throws(
        () => new RegisterCustomerService({ customerRepository: new FakeCustomerRepository() }),
        /requer CustomerRepository, UserRepository e CustomerNumberGenerator/
    );
});

test('deve registar um cliente associado a um User Customer', async () => {
    const { service, repository } = createService();

    const result = await service.execute({
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        dietaryRestrictions: ['Vegetarian', 'Vegetarian'],
        dietaryConsent: true
    });

    assert.equal(result.customerNumber, 'CUS-000001');
    assert.equal(result.userId, USER_ID);
    assert.equal(result.phoneNumber, '+351 912345678');
    assert.deepEqual(result.dietaryRestrictions, ['Vegetarian']);
    assert.equal(repository.customers.length, 1);
});

test('deve rejeitar restrições alimentares sem consentimento explícito (GDP01)', async () => {
    const { service, repository } = createService();

    await assert.rejects(
        service.execute({
            userId: USER_ID,
            phoneNumber: '912345678',
            dietaryRestrictions: ['Vegetarian']
        }),
        /consentimento explícito/
    );

    assert.equal(repository.customers.length, 0);
});

test('deve usar uma lista vazia de restrições por omissão', async () => {
    const { service } = createService();

    const result = await service.execute({
        userId: USER_ID,
        phoneNumber: '912345678'
    });

    assert.deepEqual(result.dietaryRestrictions, []);
});

test('deve rejeitar um User inexistente', async () => {
    const { service, repository } = createService({ users: [] });

    await assert.rejects(
        service.execute({ userId: USER_ID, phoneNumber: '912345678' }),
        error => error.code === 'VALIDATION_ERROR'
    );

    assert.equal(repository.customers.length, 0);
});

test('deve rejeitar um User sem a role Customer', async () => {
    const { service, repository } = createService({
        users: [{ id: USER_ID, roles: [ROLES.STAFF] }]
    });

    await assert.rejects(
        service.execute({ userId: USER_ID, phoneNumber: '912345678' }),
        error => error.code === 'VALIDATION_ERROR'
    );

    assert.equal(repository.customers.length, 0);
});

test('deve rejeitar um cliente sem telefone', async () => {
    const { service, repository } = createService();

    await assert.rejects(
        service.execute({ userId: USER_ID }),
        /número de telefone do cliente é obrigatório/
    );

    assert.equal(repository.customers.length, 0);
});
