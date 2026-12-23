
'use strict';

const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

const MongoCustomerNumberGenerator = require('../database/adapters/MongoCustomerNumberGenerator');

const User = require('../../domain/user/User');
const Customer = require('../../domain/customer/Customer');
const { ROLES } = require('../../domain/user/Role');

const UserModel = require('../database/models/UserModel');
const CustomerModel = require('../database/models/CustomerModel');
const CounterModel = require('../database/models/CounterModel');

const BootstrapRunner = require('./BootstrapRunner');

const BOOTSTRAP_ID = 'initial-manager-customer-v1';

async function bootstrapInitialManagerCustomer() {

    // Customer numbers are taken inside the transaction, so the collection of
    // the sequence must exist before it starts.
    await CounterModel.createCollection();

    await BootstrapRunner.run(BOOTSTRAP_ID, async session => {

        const name = process.env.BOOTSTRAP_MANAGER_CUSTOMER_NAME?.trim();
        const email = process.env.BOOTSTRAP_MANAGER_CUSTOMER_EMAIL?.trim().toLowerCase();
        const password = process.env.BOOTSTRAP_MANAGER_CUSTOMER_PASSWORD;
        const phoneNumber = process.env.BOOTSTRAP_MANAGER_CUSTOMER_PHONE_NUMBER?.trim();

        if (!name) {
            throw new Error('BOOTSTRAP_MANAGER_CUSTOMER_NAME não está definido.');
        }

        if (!email) {
            throw new Error('BOOTSTRAP_MANAGER_CUSTOMER_EMAIL não está definido.');
        }

        if (!password || password.length < 12) {
            throw new Error('A password inicial do Manager + Customer deve ter pelo menos 12 caracteres.');
        }

        if (!phoneNumber) {
            throw new Error('BOOTSTRAP_MANAGER_CUSTOMER_PHONE_NUMBER não está definido.');
        }

        const existingUser = await UserModel.findOne({ email })
            .session(session);

        if (existingUser) {
            throw new Error('O email definido para o Manager + Customer já está registado.');
        }

        const userId = randomUUID();
        const customerId = await new MongoCustomerNumberGenerator().nextCustomerNumber(session);

        const passwordHash = await bcrypt.hash(password, 12);

        const now = new Date();

        const user = new User({
            id: userId,
            name,
            email,
            passwordHash,
            roles: [
                ROLES.MANAGER,
                ROLES.CUSTOMER
            ],
            active: true,
            activatedAt: now,
            createdAt: now,
            updatedAt: now
        });

        const customer = new Customer({
            customerNumber: customerId,
            userId: user.id,
            phoneNumber,
            dietaryRestrictions: []
        });

        await UserModel.create([{
            _id: user.id,
            name: user.name,
            email: user.email,
            passwordHash: user.passwordHash,
            roles: user.roles,
            active: user.active,
            activatedAt: user.activatedAt
        }], { session });

        await CustomerModel.create([{
            _id: customer.customerNumber,
            userId: customer.userId,
            phoneNumber: customer.phoneNumber,
            dietaryRestrictions: customer.dietaryRestrictions
        }], { session });

    });
}

module.exports = bootstrapInitialManagerCustomer;
