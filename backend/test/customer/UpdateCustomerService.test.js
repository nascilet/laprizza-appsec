const test = require('node:test');
const assert = require('node:assert/strict');

const UpdateCustomerService =
    require('../../src/application/customer/UpdateCustomerService');

const FakeCustomerRepository = require('../helpers/FakeCustomerRepository');

const CUSTOMER_ID = 'CUS-000001';
const USER_ID = '507f1f77bcf86cd799439099';

function createValidCustomerData(overrides = {}) {
    return {
        customerNumber: CUSTOMER_ID,
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        dietaryRestrictions: ['Vegetarian'],
        dietaryConsent: { granted: true, updatedAt: new Date('2026-11-20T10:00:00Z') },
        ...overrides
    };
}

function createService(customerData = createValidCustomerData()) {
    const repository = new FakeCustomerRepository([customerData]);

    return {
        service: new UpdateCustomerService(repository),
        repository
    };
}

test('deve exigir um CustomerRepository', () => {
    assert.throws(
        () => new UpdateCustomerService(),
        /requer CustomerRepository/
    );
});

test('deve atualizar o telefone de um cliente', async () => {
    const { service } = createService();

    const result = await service.execute(CUSTOMER_ID, {
        phoneNumber: ' +351 934567890 '
    });

    assert.equal(result.customerNumber, CUSTOMER_ID);
    assert.equal(result.userId, USER_ID);
    assert.equal(result.phoneNumber, '+351 934567890');

    assert.deepEqual(result.dietaryRestrictions, ['Vegetarian']);
});

test('deve atualizar as restrições alimentares', async () => {
    const { service } = createService();

    const result = await service.execute(CUSTOMER_ID, {
        dietaryRestrictions: ['Gluten', 'Gluten', 'Lactose']
    });

    assert.deepEqual(result.dietaryRestrictions, ['Gluten', 'Lactose']);
    assert.equal(result.phoneNumber, '+351 912345678');
});

test('deve rejeitar um identificador inválido', async () => {
    const { service } = createService();

    await assert.rejects(
        service.execute('id-invalido', { phoneNumber: '912345678' }),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar dados que não sejam um objeto', async () => {
    const { service } = createService();

    await assert.rejects(
        service.execute(CUSTOMER_ID, null),
        error => error.code === 'VALIDATION_ERROR'
    );

    await assert.rejects(
        service.execute(CUSTOMER_ID, []),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar uma atualização sem campos', async () => {
    const { service } = createService();

    await assert.rejects(
        service.execute(CUSTOMER_ID, {}),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar campos que pertencem ao User ou à identidade', async () => {
    const { service } = createService();

    for (const field of ['customerNumber', 'userId', 'name', 'email']) {
        await assert.rejects(
            service.execute(CUSTOMER_ID, { [field]: 'x' }),
            error => error.code === 'VALIDATION_ERROR',
            `o campo ${field} não deve ser atualizável`
        );
    }
});

test('deve rejeitar a atualização de um cliente inexistente', async () => {
    const { service } = createService();

    await assert.rejects(
        service.execute('CUS-000002', {
            phoneNumber: '912345678'
        }),
        error => error.code === 'NOT_FOUND'
    );
});

test('deve rejeitar um telefone inválido sem alterar o cliente', async () => {
    const { service, repository } = createService();

    await assert.rejects(
        service.execute(CUSTOMER_ID, { phoneNumber: '123' }),
        /número de telefone do cliente é inválido/
    );

    const stored = await repository.findById(CUSTOMER_ID);
    assert.equal(stored.phoneNumber, '+351 912345678');
});

test('deve rejeitar uma atualização quando o cliente desaparece antes de ser atualizado', async () => {
    const { service, repository } = createService();

    repository.updateById = async () => null;

    await assert.rejects(
        service.execute(CUSTOMER_ID, { phoneNumber: '912345678' }),
        error => error.code === 'NOT_FOUND'
    );
});
