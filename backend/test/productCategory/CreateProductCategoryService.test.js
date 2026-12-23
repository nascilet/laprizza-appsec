
const test = require('node:test');
const assert = require('node:assert/strict');
const ConflictError = require('../../src/application/errors/ConflictError');

const CreateProductCategoryService = require(
    '../../src/application/productCategory/CreateProductCategoryService'
);

function createRepository(overrides = {}) {
    return {
        create: async data => ({
            code: 'PIZZAS',
            name: data.name,
            description: data.description,
            createdAt: new Date('2026-01-01T10:00:00Z'),
            updatedAt: new Date('2026-01-01T10:00:00Z')
        }),
        ...overrides
    };
}

test('cria uma categoria e devolve os dados públicos', async () => {
    const repository = createRepository();
    const service = new CreateProductCategoryService(repository);

    const result = await service.execute({
        name: ' Pizzas ',
        description: ' Pizzas do menu '
    });

    assert.equal(result.code, 'PIZZAS');
    assert.equal(result.name, 'Pizzas');
    assert.equal(result.description, 'Pizzas do menu');
    assert.ok(result.createdAt instanceof Date);
    assert.ok(result.updatedAt instanceof Date);
});

test('cria uma categoria com descrição vazia por omissão', async () => {
    let receivedData;

    const repository = createRepository({
        create: async data => {
            receivedData = data;
            return {
                code: 'PIZZAS',
                ...data
            };
        }
    });

    const service = new CreateProductCategoryService(repository);

    const result = await service.execute({ name: 'Bebidas' });

    assert.equal(receivedData.name, 'Bebidas');
    assert.equal(receivedData.description, '');
    assert.equal(result.description, '');
    assert.ok(result.code);
});

test('rejeita a criação sem nome', async () => {
    const service = new CreateProductCategoryService(createRepository());

    await assert.rejects(
        service.execute({ description: 'Sem nome' }),
        {
            message: 'O nome da categoria é obrigatório.',
            name: 'DomainValidationError'
        }
    );
});

test('rejeita a criação quando o nome já existe', async () => {
    const repository = createRepository({
        create: async () => {
            throw new ConflictError('Já existe uma categoria com esse nome.');
        }
    });

    const service = new CreateProductCategoryService(repository);

    await assert.rejects(
        service.execute({ name: 'Pizzas' }),
        {
            message: 'Já existe uma categoria com esse nome.',
            code: 'CONFLICT'
        }
    );
});

test('propaga erros inesperados do repositório', async () => {
    const repository = createRepository({
        create: async () => {
            throw new Error('Erro de base de dados');
        }
    });

    const service = new CreateProductCategoryService(repository);

    await assert.rejects(
        service.execute({ name: 'Pizzas' }),
        { message: 'Erro de base de dados' }
    );
});
