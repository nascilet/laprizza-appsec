const test = require('node:test');
const assert = require('node:assert/strict');

const Customer = require('../../src/domain/customer/Customer');
const Address = require('../../src/domain/customer/Address');
const MarketingConsent = require('../../src/domain/customer/MarketingConsent');
const DomainValidationError = require('../../src/domain/errors/DomainValidationError');

const CUSTOMER_ID = 'CUS-000001';
const USER_ID = '6acfe0373706541a30c88eab';

const PORTO = { street: 'Rua Dr. António Bernardino de Almeida 431', city: 'Porto', postalCode: '4200-072' };
const LISBOA = { street: 'Avenida da Liberdade 1', city: 'Lisboa', postalCode: '1250-096' };

function createCustomer(overrides = {}) {
    return new Customer({
        customerNumber: CUSTOMER_ID,
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        ...overrides
    });
}

// ---------- Address ----------

test('Address normaliza espaços e o código postal', () => {
    const address = new Address({
        street: '  Rua   das Flores  12 ',
        city: ' Porto ',
        postalCode: ' sw1a 1aa '
    });

    assert.deepEqual(address.toJSON(), {
        street: 'Rua das Flores 12',
        city: 'Porto',
        postalCode: 'SW1A 1AA'
    });
    assert.ok(Object.isFrozen(address));
});

test('Address exige rua, cidade e código postal', () => {
    for (const field of ['street', 'city', 'postalCode']) {
        assert.throws(
            () => new Address({ ...PORTO, [field]: '  ' }),
            DomainValidationError
        );
    }
});

test('Address rejeita códigos postais com caracteres inválidos', () => {
    assert.throws(
        () => new Address({ ...PORTO, postalCode: '4200/072' }),
        /código postal da morada é inválido/
    );
    assert.throws(
        () => new Address({ ...PORTO, postalCode: '-4200' }),
        /código postal da morada é inválido/
    );
});

test('Address rejeita valores demasiado longos', () => {
    assert.throws(
        () => new Address({ ...PORTO, street: 'x'.repeat(Address.STREET_MAX_LENGTH + 1) }),
        /não pode ter mais de/
    );
});

test('Address compara por valor, sem distinguir maiúsculas na rua e cidade', () => {
    const a = new Address(PORTO);
    const b = new Address({ ...PORTO, city: 'PORTO' });

    assert.ok(a.equals(b));
    assert.ok(!a.equals(new Address(LISBOA)));
});

// ---------- MarketingConsent ----------

test('MarketingConsent não é concedido por omissão', () => {
    const consent = MarketingConsent.notGranted();

    assert.deepEqual(consent.toJSON(), { granted: false, updatedAt: null });
});

test('MarketingConsent concedido exige data', () => {
    assert.throws(
        () => new MarketingConsent({ granted: true }),
        /tem de ter data/
    );
});

test('MarketingConsent rejeita valores não booleanos', () => {
    assert.throws(
        () => new MarketingConsent({ granted: 'yes' }),
        /verdadeiro ou falso/
    );
    assert.throws(
        () => MarketingConsent.notGranted().change(1),
        /verdadeiro ou falso/
    );
});

test('MarketingConsent regista a data de cada decisão', () => {
    const grantedAt = new Date('2026-11-01T10:00:00Z');
    const withdrawnAt = new Date('2026-11-10T10:00:00Z');

    const granted = MarketingConsent.notGranted().change(true, grantedAt);
    const withdrawn = granted.change(false, withdrawnAt);

    assert.deepEqual(granted.toJSON(), { granted: true, updatedAt: grantedAt });
    assert.deepEqual(withdrawn.toJSON(), { granted: false, updatedAt: withdrawnAt });
});

test('MarketingConsent mantém a data original quando a decisão não muda', () => {
    const grantedAt = new Date('2026-11-01T10:00:00Z');
    const granted = MarketingConsent.notGranted().change(true, grantedAt);

    assert.equal(granted.change(true, new Date('2026-12-01T00:00:00Z')), granted);
});

test('MarketingConsent aceita datas serializadas vindas da persistência', () => {
    const consent = MarketingConsent.from({
        granted: true,
        updatedAt: '2026-11-01T10:00:00.000Z'
    });

    assert.equal(consent.granted, true);
    assert.ok(consent.updatedAt instanceof Date);
});

// ---------- Customer ----------

test('Customer novo não tem moradas e não tem consentimento de marketing', () => {
    const customer = createCustomer();

    assert.deepEqual(customer.addresses, []);
    assert.equal(customer.marketingConsent.granted, false);
});

test('Customer pode ter várias moradas e remove duplicados', () => {
    const customer = createCustomer({
        addresses: [PORTO, LISBOA, { ...PORTO, city: 'porto' }]
    });

    assert.equal(customer.addresses.length, 2);
    assert.ok(customer.addresses.every(address => address instanceof Address));
});

test('Customer rejeita moradas inválidas ou em excesso', () => {
    assert.throws(
        () => createCustomer({ addresses: 'Porto' }),
        /numa lista/
    );

    assert.throws(
        () => createCustomer({ addresses: [{ street: 'Rua', city: 'Porto' }] }),
        /código postal da morada é obrigatório/
    );

    const many = Array.from({ length: Customer.MAX_ADDRESSES + 1 }, (_, index) => ({
        ...PORTO,
        street: `Rua ${index}`
    }));

    assert.throws(() => createCustomer({ addresses: many }), /mais de/);
});

test('Customer.update altera moradas sem tocar no consentimento', () => {
    const grantedAt = new Date('2026-11-01T10:00:00Z');
    const customer = createCustomer({
        addresses: [PORTO],
        marketingConsent: { granted: true, updatedAt: grantedAt }
    });

    customer.update({ addresses: [LISBOA], marketingConsent: { granted: false } });

    assert.deepEqual(customer.addresses.map(a => a.city), ['Lisboa']);
    assert.equal(customer.marketingConsent.granted, true);
    assert.deepEqual(customer.marketingConsent.updatedAt, grantedAt);
});

test('Customer.update não aplica nenhuma alteração se uma morada for inválida', () => {
    const customer = createCustomer({ addresses: [PORTO] });

    assert.throws(
        () => customer.update({
            phoneNumber: '+351 934567890',
            addresses: [{ ...LISBOA, postalCode: '' }]
        }),
        DomainValidationError
    );

    assert.equal(customer.phoneNumber, '+351 912345678');
    assert.deepEqual(customer.addresses.map(a => a.city), ['Porto']);
});

test('Customer.changeMarketingConsent concede e retira o consentimento', () => {
    const customer = createCustomer();
    const date = new Date('2026-11-20T09:00:00Z');

    customer.changeMarketingConsent(true, date);
    assert.deepEqual(customer.marketingConsent.toJSON(), { granted: true, updatedAt: date });

    customer.changeMarketingConsent(false, date);
    assert.equal(customer.marketingConsent.granted, false);
});

test('Customer.toData devolve dados simples para o repositório', () => {
    const customer = createCustomer({ addresses: [PORTO] });

    assert.deepEqual(customer.toData(), {
        customerNumber: CUSTOMER_ID,
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        dietaryRestrictions: [],
        addresses: [PORTO],
        marketingConsent: { granted: false, updatedAt: null },
        dietaryConsent: { granted: false, updatedAt: null }
    });
});
