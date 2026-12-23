
const test = require('node:test');
const assert = require('node:assert/strict');

const ListCustomersService =
    require('../../src/application/customer/ListCustomersService');

const FakeCustomerRepository = require('../helpers/FakeCustomerRepository');

function createCustomerListData() {
    return [
        {
            customerNumber: 'CUS-000001',
            name: 'Rita Silva',
            email: 'rita@example.com',
            phoneNumber: '+351 912345678',
            dietaryRestrictions: ['Vegetarian']
        },
        {
            customerNumber: 'CUS-000002',
            name: 'João Costa',
            email: 'joao@example.com',
            phoneNumber: '+351 923456789',
            dietaryRestrictions: []
        },
        {
            customerNumber: 'CUS-000003',
            name: 'Mariana Rita',
            email: 'mariana@example.com',
            phoneNumber: null,
            dietaryRestrictions: ['Vegan']
        }
    ];
}

function createService() {
    const repository = new FakeCustomerRepository(
        createCustomerListData()
    );

    return new ListCustomersService(repository);
}

test('deve listar todos os clientes por ordem alfabética', async () => {
    const service = createService();

    const result = await service.execute();

    assert.equal(result.length, 3);
    assert.deepEqual(
        result.map(customer => customer.name),
        ['João Costa', 'Mariana Rita', 'Rita Silva']
    );
});

test('deve pesquisar clientes por nome parcial, ignorando maiúsculas', async () => {
    const service = createService();

    const result = await service.execute({ name: 'rita' });

    assert.equal(result.length, 2);
    assert.ok(
        result.every(customer =>
            customer.name.toLowerCase().includes('rita')
        )
    );
});

test('deve pesquisar clientes por email exato', async () => {
    const service = createService();

    const result = await service.execute({
        email: 'RITA@EXAMPLE.COM'
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].name, 'Rita Silva');
});

test('deve pesquisar clientes por telefone', async () => {
    const service = createService();

    const result = await service.execute({
        phoneNumber: '+351 923456789'
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].name, 'João Costa');
});

test('deve rejeitar um nome de pesquisa vazio', async () => {
    const service = createService();

    await assert.rejects(
        service.execute({ name: ' ' }),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar um email de pesquisa inválido', async () => {
    const service = createService();

    await assert.rejects(
        service.execute({ email: 'email-invalido' }),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve rejeitar um telefone de pesquisa inválido', async () => {
    const service = createService();

    await assert.rejects(
        service.execute({ phoneNumber: 'abc' }),
        error => error.code === 'VALIDATION_ERROR'
    );
});

test('deve devolver uma lista vazia quando não existem resultados', async () => {
    const service = createService();

    const result = await service.execute({
        name: 'Cliente Inexistente'
    });

    assert.deepEqual(result, []);
});
