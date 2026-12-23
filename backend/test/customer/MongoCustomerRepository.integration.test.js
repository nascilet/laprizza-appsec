const { describe, test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const CustomerModel = require('../../src/infrastructure/database/models/CustomerModel');
const UserModel = require('../../src/infrastructure/database/models/UserModel');
const MongoCustomerRepository =
    require('../../src/infrastructure/database/repositories/MongoCustomerRepository');
const Customer = require('../../src/domain/customer/Customer');
const { ROLES } = require('../../src/domain/user/Role');
const { activeUserData } = require('../helpers/session');

describe('MongoCustomerRepository - addresses and marketing consent', () => {
    let mongoServer;
    let repository;
    let userId;

    before(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());
        repository = new MongoCustomerRepository();
    }, { timeout: 120000 });

    beforeEach(async () => {
        await CustomerModel.deleteMany({});
        await UserModel.deleteMany({});

        const user = await UserModel.create(
            activeUserData({ email: 'repo-customer@example.com', roles: [ROLES.CUSTOMER] })
        );

        userId = user._id.toString();
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    });

    test('persists addresses and consent created by the domain', async () => {
        const customer = new Customer({
            customerNumber: 'CUS-000001',
            userId,
            phoneNumber: '+351 912345678',
            addresses: [{ street: 'Rua das Flores 12', city: 'Porto', postalCode: '4050-262' }]
        });

        customer.changeMarketingConsent(true, new Date('2026-11-20T10:00:00Z'));

        const created = await repository.create(customer.toData());

        assert.deepEqual(created.addresses, [
            { street: 'Rua das Flores 12', city: 'Porto', postalCode: '4050-262' }
        ]);
        assert.equal(created.marketingConsent.granted, true);
        assert.deepEqual(created.marketingConsent.updatedAt, new Date('2026-11-20T10:00:00Z'));
    });

    test('reads legacy documents without addresses or consent as not granted', async () => {
        const id = 'CUS-000002';

        await CustomerModel.collection.insertOne({
            _id: id,
            userId,
            phoneNumber: '+351 912345678',
            dietaryRestrictions: []
        });

        const customer = await repository.findById(id);

        assert.deepEqual(customer.addresses, []);
        assert.deepEqual(customer.marketingConsent, { granted: false, updatedAt: null });
        assert.deepEqual(customer.dietaryConsent, { granted: false, updatedAt: null });
    });

    test('stores the dietary consent and its date', async () => {
        const customer = new Customer({
            customerNumber: 'CUS-000004',
            userId,
            phoneNumber: '+351 912345678'
        });

        customer.changeDietaryConsent(true, new Date('2026-11-22T10:00:00Z'));
        customer.update({ dietaryRestrictions: ['Gluten'] });
        await CustomerModel.deleteMany({});

        const created = await repository.create(customer.toData());

        assert.deepEqual(created.dietaryRestrictions, ['Gluten']);
        assert.deepEqual(created.dietaryConsent, {
            granted: true,
            updatedAt: new Date('2026-11-22T10:00:00Z')
        });
    });

    test('updates only the consent without touching addresses', async () => {
        const created = await repository.create({
            customerNumber: 'CUS-000003',
            userId,
            phoneNumber: '+351 912345678',
            dietaryRestrictions: ['Gluten'],
            addresses: [{ street: 'Rua A', city: 'Porto', postalCode: '4000-001' }]
        });

        const updated = await repository.updateById(created.customerNumber, {
            marketingConsent: { granted: false, updatedAt: new Date('2026-11-21T00:00:00Z') }
        });

        assert.equal(updated.addresses.length, 1);
        assert.deepEqual(updated.dietaryRestrictions, ['Gluten']);
        assert.equal(updated.marketingConsent.granted, false);
    });
});
