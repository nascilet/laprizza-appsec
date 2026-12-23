const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const bootstrapProductCategories = require('../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapProductImages = require('../../src/infrastructure/bootstrap/bootstrapProductImages');

const ProductModel = require('../../src/infrastructure/database/models/ProductModel');
const ProductCategoryModel = require('../../src/infrastructure/database/models/ProductCategoryModel');
const ProductImageModel = require('../../src/infrastructure/database/models/ProductImageModel');

describe('Demonstration catalogue bootstrap', () => {
    let replSet;

    before(async () => {
        replSet = await MongoMemoryReplSet.create({
            replSet: { count: 1 },
            instanceOpts: [{ launchTimeout: 60000 }]
        });
        await mongoose.connect(replSet.getUri());

        await bootstrapProductCategories();
        await bootstrapAllergens();
        await bootstrapPizzaSizes();
        await bootstrapPizzaComponentTypes();
        await bootstrapProducts();
        await bootstrapProductImages();
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (replSet) {
            await replSet.stop();
        }
    });

    test('does not seed salads, the orange soda or the marinara', async () => {
        assert.equal(await ProductCategoryModel.exists({ name: 'Salads' }), null);

        for (const name of ['Caesar Salad', 'Caprese Salad', 'Orange Soda 33cl', 'Marinara']) {
            assert.equal(await ProductModel.exists({ name }), null, name);
        }
    });

    test('gives a picture to the listed sellable products and to no other product', async () => {
        const { productImages, ASSETS_DIRECTORY } = bootstrapProductImages;

        for (const file of Object.values(productImages)) {
            assert.ok(fs.existsSync(path.join(ASSETS_DIRECTORY, file)), file);
        }

        const products = await ProductModel.find().lean();
        const images = await ProductImageModel.find({}, { productId: 1, contentType: 1 }).lean();
        const withImage = new Set(images.map(image => image.productId));

        for (const product of products) {
            const listed = Object.hasOwn(productImages, product.name);

            if (listed) {
                assert.ok(product.isSellable, `${product.name} must be sellable`);
            }

            assert.equal(withImage.has(String(product._id)), listed, product.name);
        }

        assert.equal(images.length, Object.keys(productImages).length);
        assert.ok(images.every(image => image.contentType === 'image/webp'));
    });
});
