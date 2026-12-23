
const test = require('node:test');
const assert = require('node:assert/strict');

const ProductCategory = require(
    '../../src/domain/productCategory/ProductCategory'
);

test('cria uma categoria com dados válidos', () => {
    const category = ProductCategory.create({
        name: ' Pizzas ',
        description: ' Pizzas do menu '
    });

    assert.equal(category.name, 'Pizzas');
    assert.equal(category.description, 'Pizzas do menu');
    assert.equal(category.code, 'PIZZAS');
});

test('permite uma descrição vazia', () => {
    const category = ProductCategory.create({
        name: 'Bebidas'
    });

    assert.equal(category.name, 'Bebidas');
    assert.equal(category.description, '');
});

test('rejeita um nome vazio', () => {
    assert.throws(
        () => ProductCategory.create({ name: '   ' }),
        {
            message: 'O nome da categoria é obrigatório.',
            name: 'DomainValidationError'
        }
    );
});

test('rejeita um nome que não seja texto', () => {
    assert.throws(
        () => ProductCategory.create({ name: 123 }),
        {
            message: 'O nome da categoria é obrigatório.',
            name: 'DomainValidationError'
        }
    );
});

test('rejeita uma descrição que não seja texto', () => {
    assert.throws(
        () => ProductCategory.create({
            name: 'Pizzas',
            description: 123
        }),
        {
            message: 'A descrição da categoria tem de ser texto.',
            name: 'DomainValidationError'
        }
    );
});

test('mantém o identificador fornecido', () => {
    const category = new ProductCategory({
        code: 'PIZZAS',
        name: 'Sobremesas'
    });

    assert.equal(category.code, 'PIZZAS');
});

// ADR-0024: the identity is a business code chosen by the domain.
test('identifica a categoria por um código obtido do nome, ou indicado', () => {
    assert.equal(ProductCategory.create({ name: 'Pão de alho' }).code, 'PAO_DE_ALHO');
    assert.equal(ProductCategory.create({ name: 'Bebidas', code: 'DRINKS' }).code, 'DRINKS');
    assert.throws(() => new ProductCategory({ code: 'category-x', name: 'Bebidas' }), { name: 'DomainValidationError' });
});
