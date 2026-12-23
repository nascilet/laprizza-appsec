const { describe, test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const ConflictError = require('../../../src/application/errors/ConflictError');
const MongoPizzaSizeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaSizeRepository'
);
const PizzaSizeModel = require(
    '../../../src/infrastructure/database/models/PizzaSizeModel'
);
const ProductModel = require(
    '../../../src/infrastructure/database/models/ProductModel'
);

describe('BCK06 - MongoPizzaSizeRepository Integration', () => {
    let mongoServer;
    let repository;

    before(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });
        await PizzaSizeModel.init();

        repository = new MongoPizzaSizeRepository();
    }, { timeout: 120000 });

    beforeEach(async () => {
        await PizzaSizeModel.deleteMany({});
        await ProductModel.collection.deleteMany({});
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    }, { timeout: 30000 });

    test('saves and finds a pizza size by ID', async () => {
        const saved = await repository.create(PizzaSize.create({ name: 'Medium' }));
        const found = await repository.findById(saved.code);

        assert.ok(saved.code);
        assert.strictEqual(found.name, 'Medium');
    });

    test('finds a pizza size by name ignoring letter case', async () => {
        await repository.create(PizzaSize.create({ name: 'Medium' }));

        const found = await repository.findByName('MEDIUM');

        assert.strictEqual(found.name, 'Medium');
    });

    test('enforces unique names at database level', async () => {
        await repository.create(PizzaSize.create({ name: 'Large' }));

        await assert.rejects(
            repository.create(PizzaSize.create({ name: 'large' })),
            ConflictError
        );
    });

    test('updates the name keeping the identifier', async () => {
        const saved = await repository.create(PizzaSize.create({ name: 'Small' }));
        saved.rename('Pequena');

        const updated = await repository.save(saved);

        assert.strictEqual(updated.code, saved.code);
        assert.strictEqual(updated.name, 'Pequena');
    });

    test('searches pizza sizes by part of the name', async () => {
        await repository.create(PizzaSize.create({ name: 'Small' }));
        await repository.create(PizzaSize.create({ name: 'Large' }));

        const result = await repository.search('sma');

        assert.deepStrictEqual(result.map(size => size.name), ['Small']);
    });

    test('detects references from component size configurations', async () => {
        const saved = await repository.create(PizzaSize.create({ name: 'Medium' }));

        assert.strictEqual(await repository.isReferenced(saved.code), false);

        await ProductModel.collection.insertOne({
            _id: 'product-1',
            componentSizeConfigurations: [{ pizzaSizeCode: saved.code, price: 1.2 }]
        });

        assert.strictEqual(await repository.isReferenced(saved.code), true);
    });

    test('deletes a pizza size', async () => {
        const saved = await repository.create(PizzaSize.create({ name: 'Mini' }));

        await repository.deleteById(saved.code);

        assert.strictEqual(await repository.findById(saved.code), null);
    });
});