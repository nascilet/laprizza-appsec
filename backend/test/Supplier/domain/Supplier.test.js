const test = require('node:test');
const assert = require('node:assert/strict');

const Supplier = require('../../../src/domain/supplier/Supplier');
const SupplierOffer = require('../../../src/domain/supplier/SupplierOffer');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');

const PRODUCT_ID = '507f1f77bcf86cd799439011';

function offer(overrides = {}) {
    return new SupplierOffer({
        supplierId: 'SUP-A',
        productId: PRODUCT_ID,
        priceEur: 12,
        stockUnits: 10,
        leadTimeDays: 2,
        ...overrides
    });
}

// ---------- Supplier ----------

test('Supplier aceita um identificador de negócio e um nome opcional', () => {
    assert.deepEqual(new Supplier({ id: ' SUP-001 ' }).toJSON(), { id: 'SUP-001', name: null });
    assert.deepEqual(
        new Supplier({ id: 'moagem_norte.pt', name: '  Moagem   do Norte ' }).toJSON(),
        { id: 'moagem_norte.pt', name: 'Moagem do Norte' }
    );
});

test('Supplier rejeita identificadores vazios, longos ou com caracteres inválidos', () => {
    for (const id of ['', '  ', 'SUP A', '-SUP', 'SUP/1', 'x'.repeat(Supplier.ID_MAX_LENGTH + 1), 42]) {
        assert.throws(() => new Supplier({ id }), DomainValidationError, `id ${id}`);
    }
});

test('Supplier trata um nome vazio como ausente e rejeita nomes demasiado longos', () => {
    const supplier = new Supplier({ id: 'SUP-A', name: 'Moagem' });

    supplier.rename('   ');
    assert.equal(supplier.name, null);

    assert.throws(
        () => supplier.rename('x'.repeat(Supplier.NAME_MAX_LENGTH + 1)),
        /não pode ter mais de/
    );
    assert.throws(() => supplier.rename(12), /tem de ser texto/);
});

// ---------- SupplierOffer ----------

test('SupplierOffer calcula o preço por unidade de stock', () => {
    assert.equal(offer({ priceEur: 12, stockUnits: 10 }).pricePerStockUnit, 1.2);
    assert.equal(offer({ priceEur: 0 }).pricePerStockUnit, 0);
});

test('SupplierOffer sem limite de fornecimento fica com capacidade desconhecida (null)', () => {
    assert.equal(offer().supplyLimit, null);
    assert.equal(offer({ supplyLimit: 40 }).supplyLimit, 40);
});

test('SupplierOffer exige preço, unidades e prazo de entrega', () => {
    assert.throws(
        () => new SupplierOffer({ supplierId: 'SUP-A', productId: PRODUCT_ID }),
        error => error instanceof DomainValidationError &&
            error.details.length === 3 &&
            error.details.every(detail => detail.includes('é obrigatório'))
    );
});

test('SupplierOffer reporta todos os problemas de uma vez', () => {
    try {
        new SupplierOffer({
            supplierId: 'SUP A',
            productId: 'farinha moída',
            priceEur: -1,
            stockUnits: 2.5,
            leadTimeDays: -3,
            supplyLimit: 0
        });
        assert.fail('deveria ter falhado');
    } catch (error) {
        assert.ok(error instanceof DomainValidationError);
        assert.equal(error.details.length, 6);
    }
});

test('SupplierOffer rejeita preços que não sejam números finitos', () => {
    for (const priceEur of ['12', NaN, Infinity]) {
        assert.throws(() => offer({ priceEur }), DomainValidationError);
    }
});

test('SupplierOffer aceita prazos fracionários e rejeita prazos inválidos', () => {
    assert.equal(offer({ leadTimeDays: 1.5 }).leadTimeDays, 1.5);
    assert.throws(() => offer({ leadTimeDays: -0.5 }), DomainValidationError);
    assert.equal(offer({ leadTimeDays: 0 }).leadTimeDays, 0);
});

test('SupplierOffer identifica a oferta pelo par fornecedor/produto', () => {
    assert.equal(offer().key, SupplierOffer.keyOf('SUP-A', PRODUCT_ID.toUpperCase()));
});
