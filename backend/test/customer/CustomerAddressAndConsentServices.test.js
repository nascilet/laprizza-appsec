const test = require('node:test');
const assert = require('node:assert/strict');

const UpdateCustomerService =
    require('../../src/application/customer/UpdateCustomerService');
const UpdateMyMarketingConsentService =
    require('../../src/application/customer/UpdateMyMarketingConsentService');
const RegisterCustomerService =
    require('../../src/application/customer/RegisterCustomerService');
const ValidationError = require('../../src/application/errors/ValidationError');
const NotFoundError = require('../../src/application/errors/NotFoundError');
const { ROLES } = require('../../src/domain/user/Role');

const FakeCustomerRepository = require('../helpers/FakeCustomerRepository');

const CUSTOMER_ID = 'CUS-000001';
const USER_ID = '507f1f77bcf86cd799439099';

const PORTO = { street: 'Rua das Flores 12', city: 'Porto', postalCode: '4050-262' };

function repositoryWith(overrides = {}) {
    return new FakeCustomerRepository([{
        customerNumber: CUSTOMER_ID,
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        dietaryRestrictions: [],
        ...overrides
    }]);
}

// ---------- UpdateCustomerService ----------

test('UpdateCustomerService atualiza as moradas', async () => {
    const service = new UpdateCustomerService(repositoryWith());

    const result = await service.execute(CUSTOMER_ID, {
        addresses: [{ ...PORTO, postalCode: ' 4050-262 ' }]
    });

    assert.deepEqual(result.addresses, [PORTO]);
});

test('UpdateCustomerService não permite alterar o consentimento de marketing', async () => {
    const service = new UpdateCustomerService(repositoryWith());

    await assert.rejects(
        service.execute(CUSTOMER_ID, { marketingConsent: { granted: true } }),
        ValidationError
    );
});

test('UpdateCustomerService preserva o consentimento ao atualizar outros campos', async () => {
    const consent = { granted: true, updatedAt: new Date('2026-11-01T00:00:00Z') };
    const repository = repositoryWith({ marketingConsent: consent });
    const service = new UpdateCustomerService(repository);

    const result = await service.execute(CUSTOMER_ID, { addresses: [PORTO] });

    assert.deepEqual(result.marketingConsent, consent);
});

// ---------- UpdateMyMarketingConsentService ----------

test('UpdateMyMarketingConsentService concede o consentimento com a data da decisão', async () => {
    const repository = repositoryWith();
    const service = new UpdateMyMarketingConsentService(repository);
    const now = new Date('2026-11-20T10:00:00Z');

    const result = await service.execute(USER_ID, { granted: true }, now);

    assert.deepEqual(result.marketingConsent, { granted: true, updatedAt: now });
});

test('UpdateMyMarketingConsentService retira o consentimento', async () => {
    const repository = repositoryWith({
        marketingConsent: { granted: true, updatedAt: new Date('2026-11-01T00:00:00Z') }
    });
    const service = new UpdateMyMarketingConsentService(repository);
    const now = new Date('2026-11-20T10:00:00Z');

    const result = await service.execute(USER_ID, { granted: false }, now);

    assert.deepEqual(result.marketingConsent, { granted: false, updatedAt: now });
});

test('UpdateMyMarketingConsentService rejeita valores não booleanos', async () => {
    const service = new UpdateMyMarketingConsentService(repositoryWith());

    await assert.rejects(service.execute(USER_ID, { granted: 'true' }), ValidationError);
    await assert.rejects(service.execute('not a valid id', { granted: true }), ValidationError);
});

test('UpdateMyMarketingConsentService devolve 404 se o utilizador não tiver perfil', async () => {
    const service = new UpdateMyMarketingConsentService(new FakeCustomerRepository());

    await assert.rejects(
        service.execute(USER_ID, { granted: true }),
        NotFoundError
    );
});

test('UpdateMyMarketingConsentService exige o repositório', () => {
    assert.throws(() => new UpdateMyMarketingConsentService(), /requer CustomerRepository/);
});

// ---------- RegisterCustomerService ----------

function registerService(repository) {
    return new RegisterCustomerService({
        customerRepository: repository,
        userRepository: {
            findById: async () => ({ id: USER_ID, roles: [ROLES.CUSTOMER] })
        },
        customerNumberGenerator: { nextCustomerNumber: async () => CUSTOMER_ID }
    });
}

test('RegisterCustomerService guarda moradas e não concede consentimento por omissão', async () => {
    const repository = new FakeCustomerRepository();

    const customer = await registerService(repository).execute({
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        addresses: [PORTO]
    });

    assert.deepEqual(customer.addresses, [PORTO]);
    assert.deepEqual(customer.marketingConsent, { granted: false, updatedAt: null });
});

test('RegisterCustomerService só concede consentimento com opt-in explícito', async () => {
    const repository = new FakeCustomerRepository();

    const customer = await registerService(repository).execute({
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        marketingConsent: true
    });

    assert.equal(customer.marketingConsent.granted, true);
    assert.ok(customer.marketingConsent.updatedAt instanceof Date);
});
