
const test = require('node:test');
const assert = require('node:assert/strict');

const GetCustomerByIdService =
    require('../../src/application/customer/GetCustomerByIdService');

const FakeCustomerRepository = require('../helpers/FakeCustomerRepository');

function createValidCustomerData(overrides = {}) {
    return {
        customerNumber: 'CUS-000001',
        name: 'Rita Oliveira',
        email: 'rita@example.com',
        phoneNumber: '+351 912345678',
        dietaryRestrictions: ['Vegetarian'],
        ...overrides
    };
}

function createService(customerData = createValidCustomerData()) {
    const repository = new FakeCustomerRepository([customerData]);

    return new GetCustomerByIdService(repository);
}

test('deve consultar um cliente pelo identificador', async () => {
    const customerData = createValidCustomerData();
    const service = createService(customerData);

    const result = await service.execute(customerData.customerNumber);

    assert.equal(result.customerNumber, customerData.customerNumber);
    assert.equal(result.name, 'Rita Oliveira');
    assert.equal(result.email, 'rita@example.com');
    assert.equal(result.phoneNumber, '+351 912345678');
    assert.deepEqual(result.dietaryRestrictions, ['Vegetarian']);
});

test('deve rejeitar um identificador inválido na consulta', async () => {
    const service = createService();

    await assert.rejects(
        service.execute('id-invalido'),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar a consulta de um cliente inexistente', async () => {
    const service = createService();

    await assert.rejects(
        service.execute('CUS-000002'),
        error => error.code === 'NOT_FOUND'
    );
});
