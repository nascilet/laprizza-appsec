
const test = require('node:test');
const assert = require('node:assert/strict');
const ConflictError = require('../../src/application/errors/ConflictError');

const UpdateProductCategoryService = require(
    '../../src/application/productCategory/UpdateProductCategoryService'
);

function fakeCategory(overrides = {}) {
    return {
        code: 'PIZZAS',
        name: 'Pizzas',
        description: 'Descrição antiga',
        createdAt: new Date('2026-01-01T10:00:00Z'),
        updatedAt: new Date('2026-01-01T10:00:00Z'),
        ...overrides
    };
}

test('atualiza a descrição e mantém o nome', async () => {
    let receivedCategory;

    const repository = {
        findById: async () => fakeCategory(),
        update: async category => {
            receivedCategory = category;

            return fakeCategory({
                ...category,
                updatedAt: new Date('2026-01-03T10:00:00Z')
            });
        }
    };

    const service = new UpdateProductCategoryService(repository);

    const result = await service.execute('PIZZAS', {
        description: 'Descrição nova'
    });

    assert.deepEqual(receivedCategory, {
        code: 'PIZZAS',
        name: 'Pizzas',
        description: 'Descrição nova',
        forPredefinedPizzas: false
    });
    assert.equal(result.name, 'Pizzas');
    assert.equal(result.description, 'Descrição nova');
});

test('atualiza o nome', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        update: async category => ({
            ...fakeCategory(),
            ...category
        })
    };

    const service = new UpdateProductCategoryService(repository);

    const result = await service.execute('PIZZAS', {
        name: 'Bebidas'
    });

    assert.equal(result.name, 'Bebidas');
    assert.equal(result.description, 'Descrição antiga');
});

test('devolve 404 ao atualizar uma categoria inexistente', async () => {
    const repository = {
        findById: async () => null,
        update: async () => {
            assert.fail('Não devia tentar atualizar uma categoria inexistente.');
        }
    };

    const service = new UpdateProductCategoryService(repository);

    await assert.rejects(
        service.execute('unknown-id', { name: 'Nova categoria' }),
        {
            message: 'Categoria de produto não encontrada.',
            code: 'NOT_FOUND'
        }
    );
});

test('rejeita campos inválidos na atualização', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        update: async () => {
            assert.fail('Não devia atualizar com campos inválidos.');
        }
    };

    const service = new UpdateProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS', { invalidField: true }),
        {
            message: 'Indica pelo menos um campo válido: name, description ou forPredefinedPizzas.',
            code: 'VALIDATION_ERROR'
        }
    );
});

test('rejeita uma atualização sem campos', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        update: async () => {
            assert.fail('Não devia atualizar sem campos.');
        }
    };

    const service = new UpdateProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS', {}),
        {
            message: 'Indica pelo menos um campo válido: name, description ou forPredefinedPizzas.',
            code: 'VALIDATION_ERROR'
        }
    );
});

test('rejeita uma atualização para um nome já existente', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        update: async () => {
            throw new ConflictError('Já existe uma categoria com esse nome.');
        }
    };

    const service = new UpdateProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS', { name: 'Bebidas' }),
        {
            message: 'Já existe uma categoria com esse nome.',
            code: 'CONFLICT'
        }
    );
});

test('propaga erros inesperados do repositório', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        update: async () => {
            throw new Error('Erro de base de dados');
        }
    };

    const service = new UpdateProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS', { name: 'Bebidas' }),
        { message: 'Erro de base de dados' }
    );
});

test('marca uma categoria como categoria de pizzas', async () => {
    let receivedCategory;

    const service = new UpdateProductCategoryService({
        findById: async () => ({ code: 'PIZZAS', name: 'Pizzas', description: '', forPredefinedPizzas: false }),
        update: async category => {
            receivedCategory = category;
            return category;
        }
    });

    await service.execute('PIZZAS', { forPredefinedPizzas: true });

    assert.equal(receivedCategory.forPredefinedPizzas, true);
});

test('impede desmarcar uma categoria de pizzas com pizzas predefinidas', async () => {
    const service = new UpdateProductCategoryService({
        findById: async () => ({ code: 'PIZZAS', name: 'Pizzas', description: '', forPredefinedPizzas: true }),
        hasPredefinedPizzas: async () => true,
        update: async () => assert.fail('Não devia atualizar.')
    });

    await assert.rejects(
        service.execute('PIZZAS', { forPredefinedPizzas: false }),
        { name: 'ConflictError' }
    );
});

test('permite desmarcar uma categoria de pizzas sem pizzas predefinidas', async () => {
    let receivedCategory;

    const service = new UpdateProductCategoryService({
        findById: async () => ({ code: 'PIZZAS', name: 'Pizzas', description: '', forPredefinedPizzas: true }),
        hasPredefinedPizzas: async () => false,
        update: async category => {
            receivedCategory = category;
            return category;
        }
    });

    await service.execute('PIZZAS', { forPredefinedPizzas: false });

    assert.equal(receivedCategory.forPredefinedPizzas, false);
});
