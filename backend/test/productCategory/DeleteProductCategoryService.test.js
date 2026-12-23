
const test = require('node:test');
const assert = require('node:assert/strict');

const DeleteProductCategoryService = require(
    '../../src/application/productCategory/DeleteProductCategoryService'
);

function fakeCategory() {
    return {
        code: 'PIZZAS',
        name: 'Pizzas',
        description: 'Pizzas do menu'
    };
}

test('devolve 404 quando a categoria não existe', async () => {
    const repository = {
        findById: async () => null,
        isReferenced: async () => {
            assert.fail('Não deve verificar referências.');
        },
        deleteById: async () => {
            assert.fail('Não deve eliminar a categoria.');
        }
    };

    const service = new DeleteProductCategoryService(repository);

    await assert.rejects(
        service.execute('unknown-id'),
        {
            message: 'Categoria de produto não encontrada.',
            code: 'NOT_FOUND'
        }
    );
});

test('bloqueia a eliminação de uma categoria associada a produtos', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        isReferenced: async () => true,
        deleteById: async () => {
            assert.fail('Não deve eliminar categorias referenciadas.');
        }
    };

    const service = new DeleteProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS'),
        {
            message: 'Não é possível eliminar uma categoria associada a produtos.',
            code: 'CONFLICT'
        }
    );
});

test('elimina uma categoria sem produtos associados', async () => {
    const category = fakeCategory();
    let deletedId;

    const repository = {
        findById: async () => category,
        isReferenced: async () => false,
        deleteById: async id => {
            deletedId = id;
            return category;
        }
    };

    const service = new DeleteProductCategoryService(repository);
    const result = await service.execute('PIZZAS');

    assert.equal(deletedId, 'PIZZAS');
    assert.deepEqual(result, category);
});

test('devolve 404 se a categoria desaparecer antes da eliminação', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        isReferenced: async () => false,
        deleteById: async () => null
    };

    const service = new DeleteProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS'),
        {
            message: 'Categoria de produto não encontrada.',
            code: 'NOT_FOUND'
        }
    );
});

test('propaga erros inesperados do repositório', async () => {
    const repository = {
        findById: async () => fakeCategory(),
        isReferenced: async () => {
            throw new Error('Erro de base de dados');
        }
    };

    const service = new DeleteProductCategoryService(repository);

    await assert.rejects(
        service.execute('PIZZAS'),
        { message: 'Erro de base de dados' }
    );
});
