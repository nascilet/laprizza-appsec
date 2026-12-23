const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const Customer = require('../../src/domain/customer/Customer');
const DietaryConsent = require('../../src/domain/customer/DietaryConsent');
const UpdateCustomerService =
    require('../../src/application/customer/UpdateCustomerService');
const UpdateMyCustomerProfileService =
    require('../../src/application/customer/UpdateMyCustomerProfileService');
const {
    registerCustomerAccountSchema
} = require('../../src/presentation/validators/user.validator');

const FakeCustomerRepository = require('../helpers/FakeCustomerRepository');

const NUMBER = 'CUS-000001';
const USER_ID = '6acfe0373706541a30c88eab';
const DATE = new Date('2026-11-22T10:00:00Z');

function data(overrides = {}) {
    return {
        customerNumber: NUMBER,
        userId: USER_ID,
        phoneNumber: '+351 912345678',
        ...overrides
    };
}

describe('Explicit consent for dietary restrictions (GDP01)', () => {
    test('is never granted by default and records the date of the decision', () => {
        const customer = new Customer(data());

        assert.deepEqual(customer.dietaryConsent.toJSON(), { granted: false, updatedAt: null });

        customer.changeDietaryConsent(true, DATE);
        assert.deepEqual(customer.dietaryConsent.toJSON(), { granted: true, updatedAt: DATE });

        assert.throws(() => new DietaryConsent({ granted: true }), /tem de ter data/);
    });

    test('new restrictions are rejected without consent and leave the state unchanged', () => {
        const customer = new Customer(data());

        assert.throws(
            () => customer.update({ phoneNumber: '934567890', dietaryRestrictions: ['Gluten'] }),
            /consentimento explícito/
        );
        assert.deepEqual(customer.dietaryRestrictions, []);
        assert.equal(customer.phoneNumber, '+351 912345678');
    });

    test('restrictions stored before the consent existed can be read and removed', () => {
        const customer = new Customer(data({ dietaryRestrictions: ['Gluten', 'Lactose'] }));

        customer.update({ phoneNumber: '934567890' });
        customer.update({ dietaryRestrictions: ['Gluten'] });

        assert.deepEqual(customer.dietaryRestrictions, ['Gluten']);
    });

    test('withdrawing the consent removes the restrictions', () => {
        const customer = new Customer(data());

        customer.changeDietaryConsent(true, DATE);
        customer.update({ dietaryRestrictions: ['Gluten'] });
        customer.changeDietaryConsent(false, DATE);

        assert.deepEqual(customer.dietaryRestrictions, []);
    });

    test('the Customer consents and records the restrictions in one operation', async () => {
        const customerRepository = new FakeCustomerRepository([data()]);
        const service = new UpdateMyCustomerProfileService({
            customerRepository,
            updateCustomerService: new UpdateCustomerService(customerRepository)
        });

        const saved = await service.execute(USER_ID, {
            dietaryRestrictions: ['Gluten'],
            dietaryConsent: true
        });

        assert.deepEqual(saved.dietaryRestrictions, ['Gluten']);
        assert.equal(saved.dietaryConsent.granted, true);
        assert.ok(saved.dietaryConsent.updatedAt instanceof Date);

        const withdrawn = await service.execute(USER_ID, { dietaryConsent: false });

        assert.deepEqual(withdrawn.dietaryRestrictions, []);
        assert.equal(withdrawn.dietaryConsent.granted, false);
    });

    test('a Manager needs the consent of the Customer and cannot give it', async () => {
        const repository = new FakeCustomerRepository([data()]);
        const service = new UpdateCustomerService(repository);

        await assert.rejects(
            service.execute(NUMBER, { dietaryRestrictions: ['Gluten'] }),
            /consentimento explícito/
        );
        await assert.rejects(
            service.execute(NUMBER, { dietaryRestrictions: ['Gluten'], dietaryConsent: true }),
            error => error.code === 'VALIDATION_ERROR'
        );
        assert.deepEqual(repository.customers[0].dietaryRestrictions, []);
    });

    test('registration rejects restrictions sent without consent', () => {
        const registration = {
            name: 'Ana Silva',
            email: 'ana@example.com',
            password: 'Password123!',
            phoneNumber: '912345678',
            dietaryRestrictions: ['Gluten']
        };

        assert.match(
            registerCustomerAccountSchema.validate(registration).error.message,
            /consentimento explícito/
        );
        assert.equal(
            registerCustomerAccountSchema.validate({ ...registration, dietaryConsent: true }).error,
            undefined
        );
    });
});
