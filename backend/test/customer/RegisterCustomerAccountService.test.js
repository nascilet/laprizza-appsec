const test = require('node:test');
const assert = require('node:assert/strict');

const RegisterCustomerAccountService =
    require('../../src/application/customer/RegisterCustomerAccountService');

const { ROLES } =
    require('../../src/domain/user/Role');

test('deve criar um User e um Customer associado', async () => {
    let receivedUserData;
    let receivedCustomerData;

    const fakeRegisterUserService = {
        execute: async (data) => {
            receivedUserData = data;

            return {
                id: '6acfe0373706541a30c88eab',
                email: 'rita@example.com',
                roles: [data.role],
                active: true
            };
        }
    };

    const fakeRegisterCustomerService = {
        execute: async (data) => {
            receivedCustomerData = data;

            return {
                id: '6acfe0373706541a30c88eac',
                ...data
            };
        }
    };

    const service = new RegisterCustomerAccountService(
        fakeRegisterUserService,
        fakeRegisterCustomerService
    );

    const result = await service.execute({
        name: 'Rita Oliveira',
        email: 'rita@example.com',
        password: 'Password123!',
        phoneNumber: '912345678',
        dietaryRestrictions: ['Gluten']
    });

    // AA03/AA06: a conta nasce inativa com a role Customer e
    // recebe um convite de ativação; nome e email pertencem ao User.
    assert.deepEqual(receivedUserData, {
        name: 'Rita Oliveira',
        email: 'rita@example.com',
        password: 'Password123!',
        role: ROLES.CUSTOMER,
        active: false,
        sendActivationInvitation: true
    });

    assert.deepEqual(receivedCustomerData, {
        userId: '6acfe0373706541a30c88eab',
        phoneNumber: '912345678',
        dietaryRestrictions: ['Gluten'],
        addresses: [],
        // AA07: sem opt-in explícito, o consentimento fica recusado.
        marketingConsent: false,
        dietaryConsent: false
    });

    assert.equal(result.user.id, '6acfe0373706541a30c88eab');
    assert.equal(result.customer.userId, result.user.id);
    assert.deepEqual(result.user.roles, [ROLES.CUSTOMER]);
});

test('deve criar um Customer sem restrições alimentares quando não são indicadas', async () => {
    let receivedCustomerData;

    const fakeRegisterUserService = {
        execute: async (data) => ({
            id: '6acfe0373706541a30c88eab',
            email: data.email,
            roles: [data.role],
            active: true
        })
    };

    const fakeRegisterCustomerService = {
        execute: async (data) => {
            receivedCustomerData = data;
            return data;
        }
    };

    const service = new RegisterCustomerAccountService(
        fakeRegisterUserService,
        fakeRegisterCustomerService
    );

    await service.execute({
        name: 'Rita Oliveira',
        email: 'rita@example.com',
        password: 'Password123!',
        phoneNumber: '912345678'
    });

    assert.deepEqual(
        receivedCustomerData.dietaryRestrictions,
        []
    );
});