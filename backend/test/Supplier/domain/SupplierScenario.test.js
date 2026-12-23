const test = require('node:test');
const assert = require('node:assert/strict');

const SupplierScenario = require('../../../src/domain/supplier/SupplierScenario');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const { FLOUR_ID, MOZZARELLA_ID, OLIVE_OIL_ID, validDocument } = require('../fixtures');

function problemsOf(document) {
    try {
        SupplierScenario.fromDocument(document);
    } catch (error) {
        assert.ok(error instanceof DomainValidationError);
        return error.details;
    }

    assert.fail('o documento deveria ser inválido');
}

test('importa um documento válido com duas ofertas para o mesmo produto', () => {
    const { scenario, suppliers } = SupplierScenario.fromDocument(validDocument());

    assert.equal(scenario.version, 1);
    assert.equal(scenario.confirmed, false);
    assert.deepEqual(scenario.supplierIds, ['SUP-A', 'SUP-B']);
    assert.equal(scenario.offersFor(FLOUR_ID).length, 2);
    assert.deepEqual(suppliers.map(supplier => supplier.toJSON()), [
        { id: 'SUP-A', name: 'Moagem do Norte' },
        { id: 'SUP-B', name: null }
    ]);
});

test('produtos sem ofertas continuam visíveis como sem fornecedor configurado', () => {
    const { scenario } = SupplierScenario.fromDocument(validDocument());
    const json = scenario.toJSON();

    assert.deepEqual(scenario.productsWithoutOffers, [OLIVE_OIL_ID]);
    assert.deepEqual(json.productsWithoutOffers, [OLIVE_OIL_ID]);
    assert.equal(
        json.products.find(product => product.productId === OLIVE_OIL_ID).hasConfiguredSupplier,
        false
    );
});

test('ofertas manuais ou geradas com LLM são marcadas como simuladas', () => {
    for (const source of ['MANUAL', 'LLM_ASSISTED']) {
        const { scenario } = SupplierScenario.fromDocument(validDocument({ source }));
        const json = scenario.toJSON();

        assert.equal(json.simulated, true);
        assert.ok(json.products.flatMap(p => p.offers).every(offer => offer.simulated === true));
    }

    const { scenario } = SupplierScenario.fromDocument(validDocument({ source: 'SUPPLIER_QUOTE' }));
    assert.equal(scenario.simulated, false);
});

test('a origem é MANUAL (simulada) por omissão', () => {
    const document = validDocument();
    delete document.source;

    const { scenario } = SupplierScenario.fromDocument(document);

    assert.equal(scenario.source, 'MANUAL');
    assert.equal(scenario.simulated, true);
});

test('rejeita ofertas sem preço ou sem prazo de entrega (demonstração WEB07)', () => {
    const document = validDocument();
    delete document.products[0].offers[0].priceEur;
    delete document.products[1].offers[0].leadTimeDays;

    const problems = problemsOf(document);

    assert.ok(problems.some(p => p.startsWith('products[0].offers[0]') && p.includes('priceEur')));
    assert.ok(problems.some(p => p.startsWith('products[1].offers[0]') && p.includes('leadTimeDays')));
});

test('rejeita referências a fornecedores não listados', () => {
    const document = validDocument();
    document.products[1].offers[0].supplierId = 'SUP-Z';

    assert.deepEqual(problemsOf(document), [
        "products[1].offers[0].supplierId: o fornecedor 'SUP-Z' não consta da lista de fornecedores"
    ]);
});

test('rejeita identificadores de fornecedor duplicados', () => {
    const document = validDocument({
        suppliers: [{ id: 'SUP-A' }, { id: 'SUP-B' }, { id: 'SUP-A', name: 'Outro' }]
    });

    assert.ok(problemsOf(document).some(p => p.includes("'SUP-A' está duplicado")));
});

test('rejeita produtos duplicados e ofertas duplicadas fornecedor/produto', () => {
    const document = validDocument();
    document.products.push({ productId: MOZZARELLA_ID.toUpperCase(), offers: [] });
    document.products[0].offers.push(
        { supplierId: 'SUP-A', priceEur: 9, stockUnits: 10, leadTimeDays: 3 }
    );

    const problems = problemsOf(document);

    assert.ok(problems.some(p => p.startsWith('products[3].productId') && p.includes('duplicado')));
    assert.ok(problems.some(p => p.startsWith('products[0].offers[2]') && p.includes('oferta duplicada')));
});

test('rejeita estrutura inválida', () => {
    assert.deepEqual(problemsOf(null), ['o documento tem de ser um objeto JSON']);
    assert.deepEqual(problemsOf([]), ['o documento tem de ser um objeto JSON']);

    const problems = problemsOf({ name: 'X', suppliers: 'SUP-A', products: [] });

    assert.ok(problems.some(p => p.startsWith('suppliers:')));
    assert.ok(problems.some(p => p.startsWith('products:')));
});

test('rejeita valores inválidos e reporta todos os problemas juntos', () => {
    const document = validDocument({ name: '', source: 'CSV' });
    document.products[0].offers[0] = {
        supplierId: 'SUP-A',
        priceEur: -2,
        stockUnits: 0,
        leadTimeDays: -1.5,
        supplyLimit: -1
    };
    document.products[2] = { productId: 'azeite virgem' };

    const problems = problemsOf(document);

    assert.ok(problems.length >= 8, problems.join('\n'));
    assert.ok(problems.some(p => p.startsWith('name:')));
    assert.ok(problems.some(p => p.startsWith('source:')));
    assert.ok(problems.some(p => p.startsWith('products[2].productId')));
    assert.ok(problems.some(p => p.startsWith('products[2].offers')));
});

test('ignora atributos opcionais desconhecidos das ofertas', () => {
    const document = validDocument();
    document.products[1].offers[0].minimumOrder = 3;

    const { scenario } = SupplierScenario.fromDocument(document);

    assert.equal(scenario.offersFor(MOZZARELLA_ID)[0].priceEur, 7.5);
});

test('confirm regista quem confirmou e quando', () => {
    const { scenario } = SupplierScenario.fromDocument(validDocument());
    const date = new Date('2026-11-20T10:00:00Z');

    scenario.confirm('6acfe0373706541a30c88eab', date);

    assert.equal(scenario.confirmed, true);
    assert.deepEqual(scenario.confirmedAt, date);
    assert.equal(scenario.confirmedBy, '6acfe0373706541a30c88eab');
    assert.throws(() => scenario.confirm(''), DomainValidationError);
});

test('revise cria uma nova versão não confirmada com a mesma identidade', () => {
    const scenario = new SupplierScenario({
        ...SupplierScenario.fromDocument(validDocument()).scenario.toData(),
        id: '6acfe0373706541a30c88e01',
        confirmedAt: new Date('2026-11-20T10:00:00Z'),
        confirmedBy: '6acfe0373706541a30c88eab'
    });

    const { scenario: revised } = scenario.revise(validDocument({ name: 'Dezembro' }));

    assert.equal(revised.id, scenario.id);
    assert.equal(revised.version, 2);
    assert.equal(revised.confirmed, false);
    assert.equal(revised.name, 'Dezembro');
    // The current version is not touched.
    assert.equal(scenario.version, 1);
    assert.equal(scenario.name, 'Fornecedores Novembro');
});

test('revise de um cenário ainda não guardado é rejeitado', () => {
    const { scenario } = SupplierScenario.fromDocument(validDocument());

    assert.throws(() => scenario.revise(validDocument()), /já guardado/);
});

test('toData e o construtor fazem a ida e volta da persistência', () => {
    const { scenario } = SupplierScenario.fromDocument(validDocument());
    scenario.confirm('6acfe0373706541a30c88eab', new Date('2026-11-20T10:00:00Z'));

    const rebuilt = new SupplierScenario({ ...scenario.toData(), id: '6acfe0373706541a30c88e01' });

    assert.deepEqual(
        { ...rebuilt.toJSON(), id: null },
        { ...scenario.toJSON(), id: null }
    );
});

test('findOffer devolve a oferta de um fornecedor para um produto', () => {
    const { scenario } = SupplierScenario.fromDocument(validDocument());

    assert.equal(scenario.findOffer('SUP-B', FLOUR_ID).supplyLimit, 50);
    assert.equal(scenario.findOffer('SUP-A', MOZZARELLA_ID), null);
});

test('o construtor rejeita um responsável sem data de confirmação', () => {
    const { scenario } = SupplierScenario.fromDocument(validDocument());

    assert.throws(
        () => new SupplierScenario({ ...scenario.toData(), confirmedBy: 'x' }),
        DomainValidationError
    );
});
