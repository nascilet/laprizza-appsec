
const test = require('node:test');
const assert = require('node:assert/strict');

const GetProductCategoryByIdService = require(
    '../../src/application/productCategory/GetProductCategoryByIdService'
);

function fakeCategory(overrides = {}) {
    return {
        code: 'PIZZAS',
        name: 'Pizzas',
        description: 'Pizzas do menu',
        createdAt: new Date('2026-01-01T10:00:00Z'),
        updatedAt: new Date('2026-01-02T10:00:00Z'),
        ...overrides
    };
}

test('consulta uma categoria existente pelo ID', async () => {
    let receivedId;

    const repository = {
        findById: async id => {
            receivedId = id;
            return fakeCategory();
        }
    };

    const service = new GetProductCategoryByIdService(repository);
    const result = await service.execute('PIZZAS');

    assert.equal(receivedId, 'PIZZAS');
    assert.equal(result.code, 'PIZZAS');
    assert.equal(result.name, 'Pizzas');
    assert.equal(result.description, 'Pizzas do menu');
});

test('devolve 404 quando a categoria não existe', async () => {
    const repository = {
        findById: async () => null
    };

    const service = new GetProductCategoryByIdService(repository);

    await assert.rejects(
        service.execute('unknown-id'),
        {
            message: 'Categoria de produto não encontrada.',
            code: 'NOT_FOUND'
        }
    );
});

test('propaga erros do repositório', async () => {
    const repository = {
        findById: async () => {
            throw new Error('Erro de base de dados');
        }
    };

    const service = new GetProductCategoryByIdService(repository);

    await assert.rejects(
        service.execute('PIZZAS'),
        { message: 'Erro de base de dados' }
    );
});
