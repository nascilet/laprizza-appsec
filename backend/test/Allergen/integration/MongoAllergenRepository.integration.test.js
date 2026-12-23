const ValidationError = require('../../../src/application/errors/ValidationError');
const { describe, test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Allergen = require('../../../src/domain/allergen/Allergen');
const MongoAllergenRepository = require(
    '../../../src/infrastructure/database/repositories/MongoAllergenRepository'
);
const AllergenModel = require(
    '../../../src/infrastructure/database/models/AllergenModel'
);
const ProductModel = require(
    '../../../src/infrastructure/database/models/ProductModel'
);
const MongoProductRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductRepository'
);
const ProductReferenceValidator = require(
    '../../../src/application/product/ProductReferenceValidator'
);
const CreateProductService = require(
    '../../../src/application/product/CreateProductService'
);

describe('BCK04 - MongoAllergenRepository Integration', () => {
    let mongoServer;
    let repository;

    before(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });
        await AllergenModel.init();

        repository = new MongoAllergenRepository();
    }, { timeout: 120000 });

    beforeEach(async () => {
        await AllergenModel.deleteMany({});
        await ProductModel.collection.deleteMany({});
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    }, { timeout: 30000 });

    test('saves and finds an allergen by ID', async () => {
        const saved = await repository.create(Allergen.create({ name: 'Glúten' }));
        const found = await repository.findById(saved.code);

        assert.strictEqual(saved.code, 'GLUTEN');
        assert.strictEqual(found.name, 'Glúten');
    });

    test('returns null for unknown or invalid identifiers', async () => {
        assert.strictEqual(await repository.findById('507f1f77bcf86cd799439011'), null);
        assert.strictEqual(await repository.findById('MILK'), null);
    });

    test('finds an allergen by name ignoring letter case', async () => {
        await repository.create(Allergen.create({ name: 'Leite' }));

        const found = await repository.findByName('LEITE');

        assert.strictEqual(found.name, 'Leite');
    });

    test('enforces unique names at database level', async () => {
        await repository.create(Allergen.create({ name: 'Ovos' }));

        await assert.rejects(
            repository.create(Allergen.create({ name: 'ovos' })),
            { code: 'CONFLICT' }
        );
    });

    test('accepts only one of two concurrent duplicated names', async () => {
        const results = await Promise.allSettled([
            repository.create(Allergen.create({ name: 'Sésamo' })),
            repository.create(Allergen.create({ name: 'SÉSAMO' }))
        ]);

        const fulfilled = results.filter(result => result.status === 'fulfilled');
        const rejected = results.filter(result => result.status === 'rejected');

        assert.strictEqual(fulfilled.length, 1);
        assert.strictEqual(rejected.length, 1);
        assert.strictEqual(rejected[0].reason.code, 'CONFLICT');
        assert.strictEqual(await AllergenModel.countDocuments(), 1);
    });

    test('rejects renaming to the name of another allergen', async () => {
        await repository.create(Allergen.create({ name: 'Soja' }));
        const other = await repository.create(Allergen.create({ name: 'Mostarda' }));

        other.rename('SOJA');

        await assert.rejects(repository.save(other), { code: 'CONFLICT' });
    });

    test('updates the name keeping the identifier', async () => {
        const saved = await repository.create(Allergen.create({ name: 'Leite' }));
        saved.rename('Leite e derivados');

        const updated = await repository.save(saved);

        assert.strictEqual(updated.code, saved.code);
        assert.strictEqual(updated.name, 'Leite e derivados');
    });

    test('searches allergens by part of the name ignoring letter case', async () => {
        await repository.create(Allergen.create({ name: 'Crustáceos' }));
        await repository.create(Allergen.create({ name: 'Moluscos' }));

        const result = await repository.search('CRUST');

        assert.deepStrictEqual(result.map(allergen => allergen.name), ['Crustáceos']);
    });

    test('lists all allergens sorted by name', async () => {
        await repository.create(Allergen.create({ name: 'Tremoço' }));
        await repository.create(Allergen.create({ name: 'Aipo' }));

        const result = await repository.search(undefined);

        assert.deepStrictEqual(result.map(allergen => allergen.name), ['Aipo', 'Tremoço']);
    });

    test('treats regular expression characters in the search literally', async () => {
        await repository.create(Allergen.create({ name: 'Glúten' }));

        assert.deepStrictEqual(await repository.search('.*'), []);
    });

    test('detects references from products', async () => {
        const saved = await repository.create(Allergen.create({ name: 'Glúten' }));
        const other = await repository.create(Allergen.create({ name: 'Ovos' }));

        await ProductModel.collection.insertOne({
            _id: 'product-1',
            allergenCodes: [saved.code]
        });

        assert.strictEqual(await repository.isReferenced(saved.code), true);
        assert.strictEqual(await repository.isReferenced(other.code), false);
    });

    test('deletes an allergen', async () => {
        const saved = await repository.create(Allergen.create({ name: 'Sulfitos' }));

        await repository.deleteById(saved.code);

        assert.strictEqual(await repository.findById(saved.code), null);
    });

    describe('association with products (BCK05)', () => {
        let createProductService;

        beforeEach(() => {
            const validator = new ProductReferenceValidator({
                productCategoryRepository: { findById: async () => ({ code: 'category-1' }) },
                allergenRepository: repository,
                pizzaComponentTypeRepository: { findById: async () => null }
            });

            createProductService = new CreateProductService(
                new MongoProductRepository(),
                validator
            );
        });
        test('persists a product associated with several allergens', async () => {
            const gluten = await repository.create(Allergen.create({ name: 'Glúten' }));
            const milk = await repository.create(Allergen.create({ name: 'Leite' }));

            const product = await createProductService.execute({
                name: 'Massa base',
                description: 'Massa de pizza tradicional',
                categoryCode: 'category-1',
                allergenCodes: [gluten.code, milk.code],
                isSellable: true,
                sellingInformation: { price: 2.5 },
                pizzaComponentTypeCode: null
            });

            const stored = await ProductModel.findById(product.id).lean();

            assert.deepStrictEqual(stored.allergenCodes, [gluten.code, milk.code]);
            assert.strictEqual(await repository.isReferenced(gluten.code), true);
        });

        test('rejects a product with an unknown allergen', async () => {
            await assert.rejects(
                createProductService.execute({
                    name: 'Massa base',
                    description: 'Massa de pizza tradicional',
                    categoryCode: 'category-1',
                    allergenCodes: ['507f1f77bcf86cd799439011'],
                    isSellable: true,
                    sellingInformation: { price: 2.5 },
                    pizzaComponentTypeCode: null
                }),
                ValidationError
            );

            assert.strictEqual(await ProductModel.countDocuments(), 0);
        });
    });
});
