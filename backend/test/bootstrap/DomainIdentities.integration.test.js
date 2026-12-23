'use strict';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const bootstrap = require('../../src/infrastructure/bootstrap/bootstrap');
const MongoCustomerNumberGenerator = require('../../src/infrastructure/database/adapters/MongoCustomerNumberGenerator');
const CounterModel = require('../../src/infrastructure/database/models/CounterModel');

const PASSWORD = 'bootstrap-password-2026';
const ENV = Object.fromEntries(
    ['ADMINISTRATOR', 'MANAGER', 'STAFF', 'CUSTOMER', 'MANAGER_CUSTOMER'].flatMap(account => [
        [`BOOTSTRAP_${account}_NAME`, account],
        [`BOOTSTRAP_${account}_EMAIL`, `${account.toLowerCase()}@example.com`],
        [`BOOTSTRAP_${account}_PASSWORD`, PASSWORD],
        [`BOOTSTRAP_${account}_PHONE_NUMBER`, '+351912345678']
    ])
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// ADR-0024: on an empty database, the bootstrap creates every concept with the
// identity chosen by the domain.
describe('Bootstrap - domain identities', () => {
    let replSet;
    const previousEnv = {};

    const all = name => mongoose.connection.collection(name).find({}).toArray();
    const ids = async name => (await all(name)).map(document => document._id).sort();

    before(async () => {
        for (const [key, value] of Object.entries(ENV)) {
            previousEnv[key] = process.env[key];
            process.env[key] = value;
        }

        replSet = await MongoMemoryReplSet.create({
            replSet: { count: 1 },
            instanceOpts: [{ launchTimeout: 60000 }]
        });
        await mongoose.connect(replSet.getUri());

        // The second run is a restart: it must not create anything again.
        await bootstrap();
        await bootstrap();
    }, { timeout: 180000 });

    after(async () => {
        await mongoose.disconnect();

        if (replSet) {
            await replSet.stop();
        }

        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    });

    test('reference data is identified by business codes', async () => {
        assert.deepEqual(await ids('pizzasizes'), ['LARGE', 'MEDIUM', 'SMALL']);
        assert.deepEqual(await ids('pizzacomponenttypes'), ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE', 'TOPPING']);

        const categories = await ids('productcategories');
        for (const code of ['PIZZAS', 'BEVERAGES', 'STARTERS', 'DESSERTS', 'INGREDIENTS']) {
            assert.ok(categories.includes(code), code);
        }

        assert.deepEqual(await ids('allergens'), [
            'CELERY', 'CRUSTACEANS', 'EGGS', 'FISH', 'GLUTEN', 'LUPIN', 'MILK', 'MOLLUSCS',
            'MUSTARD', 'PEANUTS', 'SESAME', 'SOY', 'SULPHITES', 'TREE_NUTS'
        ]);
    });

    test('customers get consecutive numbers and users opaque identifiers', async () => {
        assert.deepEqual(await ids('customers'), ['CUS-000001', 'CUS-000002']);

        const users = await ids('users');
        assert.equal(users.length, 5);
        users.forEach(id => assert.match(id, UUID));

        for (const customer of await all('customers')) {
            assert.ok(users.includes(customer.userId));
        }
    });

    test('every reference of a product points to an existing identity', async () => {
        const products = await all('products');
        const categories = new Set(await ids('productcategories'));
        const types = new Set(await ids('pizzacomponenttypes'));
        const allergens = new Set(await ids('allergens'));
        const sizes = new Set(await ids('pizzasizes'));
        const productIds = new Set(products.map(product => product._id));

        assert.ok(products.length > 0);

        for (const product of products) {
            assert.match(product._id, UUID);
            assert.ok(categories.has(product.categoryCode), `${product.name}: category`);
            assert.ok(!product.pizzaComponentTypeCode || types.has(product.pizzaComponentTypeCode), `${product.name}: type`);
            (product.allergenCodes ?? []).forEach(id => assert.ok(allergens.has(id), `${product.name}: ${id}`));
            (product.componentSizeConfigurations ?? [])
                .forEach(({ pizzaSizeCode }) => assert.ok(sizes.has(pizzaSizeCode), `${product.name}: ${pizzaSizeCode}`));
            (product.recipe?.items ?? [])
                .forEach(({ productId }) => assert.ok(productIds.has(productId), `${product.name}: recipe`));
            (product.defaultPizzaConfiguration?.components ?? [])
                .forEach(id => assert.ok(productIds.has(id), `${product.name}: component`));
        }
    });

    test('no business document is identified by an ObjectId', async () => {
        for (const name of ['allergens', 'pizzasizes', 'productcategories', 'pizzacomponenttypes', 'products', 'users', 'customers']) {
            assert.equal(
                await mongoose.connection.collection(name).countDocuments({ _id: { $type: 'objectId' } }),
                0,
                name
            );
        }
    });

    test('an aborted transaction gives its customer number back', async () => {
        const generator = new MongoCustomerNumberGenerator();
        const before = (await CounterModel.findById('customerNumber').lean()).value;

        await assert.rejects(mongoose.connection.transaction(async session => {
            await generator.nextCustomerNumber(session);
            throw new Error('abort');
        }));

        assert.equal((await CounterModel.findById('customerNumber').lean()).value, before);
        assert.equal(await generator.nextCustomerNumber(), 'CUS-000003');
    });
});
