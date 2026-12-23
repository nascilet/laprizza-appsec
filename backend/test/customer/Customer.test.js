const test = require('node:test');
const assert = require('node:assert/strict');

const Customer = require('../../src/domain/customer/Customer');

// Identity data (name, email) belongs to the associated User (AA03);
// the Customer keeps contact and dietary information only.
const CUSTOMER_ID = 'CUS-000001';
const USER_ID = '6acfe0373706541a30c88eab';

function createValidCustomer(overrides = {}) {
    return new Customer({
        customerNumber: CUSTOMER_ID,
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        dietaryRestrictions: ['Vegetarian'],
        dietaryConsent: { granted: true, updatedAt: new Date('2026-11-20T10:00:00Z') },
        ...overrides
    });
}

test('deve criar um Customer com dados válidos', () => {
    const customer = createValidCustomer();

    assert.equal(customer.customerNumber, CUSTOMER_ID);
    assert.equal(customer.userId, USER_ID);
    assert.equal(customer.phoneNumber, '+351 912345678');
    assert.deepEqual(customer.dietaryRestrictions, ['Vegetarian']);
});

test('deve rejeitar um Customer sem identificador válido', () => {
    assert.throws(
        () => createValidCustomer({ customerNumber: '' }),
        /número de cliente é inválido/
    );

    // ADR-0024: a Customer is identified by its customer number.
    for (const customerNumber of ['customer-001', '6acfe0373706541a30c88eac', 'CUS-1']) {
        assert.throws(
            () => createValidCustomer({ customerNumber }),
            /número de cliente é inválido/
        );
    }
});

test('deve rejeitar um Customer sem User associado', () => {
    assert.throws(
        () => createValidCustomer({ userId: undefined }),
        /associado a um User/
    );

    assert.throws(
        () => createValidCustomer({ userId: 'not a valid id' }),
        /associado a um User/
    );
});

test('deve rejeitar um Customer sem telefone', () => {
    assert.throws(
        () => createValidCustomer({ phoneNumber: '   ' }),
        /número de telefone do cliente é obrigatório/
    );
});

test('deve remover espaços exteriores do telefone', () => {
    const customer = createValidCustomer({
        phoneNumber: '  912345678  '
    });

    assert.equal(customer.phoneNumber, '912345678');
});

test('deve rejeitar um telefone inválido', () => {
    assert.throws(
        () => createValidCustomer({ phoneNumber: '123' }),
        /número de telefone do cliente é inválido/
    );
});

test('deve aceitar várias restrições alimentares', () => {
    const customer = createValidCustomer({
        dietaryRestrictions: ['Gluten', 'Lactose']
    });

    assert.deepEqual(customer.dietaryRestrictions, ['Gluten', 'Lactose']);
});

test('deve rejeitar restrições alimentares inválidas', () => {
    assert.throws(
        () => createValidCustomer({ dietaryRestrictions: ['Gluten', ''] }),
        /restrições alimentares/
    );

    assert.throws(
        () => createValidCustomer({ dietaryRestrictions: 'Gluten' }),
        /restrições alimentares/
    );
});

test('não deve guardar restrições alimentares duplicadas', () => {
    const customer = createValidCustomer({
        dietaryRestrictions: ['Gluten', ' Gluten ', 'Lactose']
    });

    assert.deepEqual(customer.dietaryRestrictions, ['Gluten', 'Lactose']);
});

test('deve atualizar os dados sem alterar a identidade', () => {
    const customer = createValidCustomer();

    customer.update({
        phoneNumber: '+351 934567890',
        dietaryRestrictions: ['Lactose']
    });

    assert.equal(customer.customerNumber, CUSTOMER_ID);
    assert.equal(customer.userId, USER_ID);
    assert.equal(customer.phoneNumber, '+351 934567890');
    assert.deepEqual(customer.dietaryRestrictions, ['Lactose']);
});

test('deve manter os valores não indicados numa atualização', () => {
    const customer = createValidCustomer();

    customer.update({ dietaryRestrictions: [] });

    assert.equal(customer.phoneNumber, '+351 912345678');
    assert.deepEqual(customer.dietaryRestrictions, []);
});

test('deve rejeitar uma atualização inválida sem alterar o estado', () => {
    const customer = createValidCustomer();

    assert.throws(
        () => customer.update({ phoneNumber: '' }),
        /número de telefone do cliente é obrigatório/
    );

    assert.equal(customer.phoneNumber, '+351 912345678');
});
