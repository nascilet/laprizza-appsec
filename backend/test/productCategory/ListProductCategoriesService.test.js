
const test = require('node:test');
const assert = require('node:assert/strict');

const ListProductCategoriesService = require(
    '../../src/application/productCategory/ListProductCategoriesService'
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

test('lista as categorias devolvidas pelo repositório', async () => {
    const categories = [
        fakeCategory({ code: 'PIZZAS', name: 'Bebidas' }),
        fakeCategory({ code: 'BEVERAGES', name: 'Pizzas' })
    ];

    let receivedFilters;

    const repository = {
        search: async filters => {
            receivedFilters = filters;
            return categories;
        }
    };

    const service = new ListProductCategoriesService(repository);
    const result = await service.execute();

    assert.deepEqual(receivedFilters, {});
    assert.equal(result.length, 2);
    assert.equal(result[0].name, 'Bebidas');
    assert.equal(result[1].name, 'Pizzas');
});

test('envia os filtros de nome e descrição ao repositório', async () => {
    let receivedFilters;

    const repository = {
        search: async filters => {
            receivedFilters = filters;
            return [fakeCategory()];
        }
    };

    const service = new ListProductCategoriesService(repository);

    const result = await service.execute({
        name: '  pizza  ',
        description: '  menu  '
    });

    assert.deepEqual(receivedFilters, {
        name: 'pizza',
        description: 'menu'
    });
    assert.equal(result.length, 1);
});

test('permite filtrar apenas pelo nome', async () => {
    let receivedFilters;

    const repository = {
        search: async filters => {
            receivedFilters = filters;
            return [];
        }
    };

    const service = new ListProductCategoriesService(repository);

    await service.execute({ name: 'Bebidas' });

    assert.deepEqual(receivedFilters, { name: 'Bebidas' });
});

test('permite filtrar apenas pela descrição', async () => {
    let receivedFilters;

    const repository = {
        search: async filters => {
            receivedFilters = filters;
            return [];
        }
    };

    const service = new ListProductCategoriesService(repository);

    await service.execute({ description: 'Menu' });

    assert.deepEqual(receivedFilters, { description: 'Menu' });
});

test('não envia filtros vazios ou compostos apenas por espaços', async () => {
    let receivedFilters;

    const repository = {
        search: async filters => {
            receivedFilters = filters;
            return [];
        }
    };

    const service = new ListProductCategoriesService(repository);

    await service.execute({
        name: '   ',
        description: ''
    });

    assert.deepEqual(receivedFilters, {});
});

test('propaga erros do repositório', async () => {
    const repository = {
        search: async () => {
            throw new Error('Erro de base de dados');
        }
    };

    const service = new ListProductCategoriesService(repository);

    await assert.rejects(
        service.execute(),
        { message: 'Erro de base de dados' }
    );
});
