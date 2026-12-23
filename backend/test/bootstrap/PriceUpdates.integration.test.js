const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const bootstrapProductCategories = require('../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapPriceUpdates = require('../../src/infrastructure/bootstrap/bootstrapPriceUpdates');

const ProductModel = require('../../src/infrastructure/database/models/ProductModel');
const PizzaSizeModel = require('../../src/infrastructure/database/models/PizzaSizeModel');
const BootstrapStateModel = require('../../src/infrastructure/database/models/BootstrapStateModel');

const SIZE_NAMES = ['Small', 'Medium', 'Large'];

async function sizePrices(name) {
    const sizes = new Map((await PizzaSizeModel.find().lean()).map(size => [String(size._id), size.name]));
    const product = await ProductModel.findOne({ name }).lean();
    const prices = [];

    for (const configuration of product.componentSizeConfigurations) {
        prices[SIZE_NAMES.indexOf(sizes.get(String(configuration.pizzaSizeCode)))] = configuration.price;
    }

    return prices;
}

async function setSizePrices(name, prices) {
    const sizes = new Map((await PizzaSizeModel.find().lean()).map(size => [String(size._id), size.name]));
    const product = await ProductModel.findOne({ name }).lean();

    await ProductModel.updateOne(
        { _id: product._id },
        {
            $set: {
                componentSizeConfigurations: product.componentSizeConfigurations.map(configuration => ({
                    ...configuration,
                    price: prices[SIZE_NAMES.indexOf(sizes.get(String(configuration.pizzaSizeCode)))]
                }))
            }
        }
    );
}

const priceOf = async name => (await ProductModel.findOne({ name }).lean()).sellingInformation.price;
const setPrice = (name, price) => ProductModel.updateOne({ name }, { $set: { 'sellingInformation.price': price } });

// WEB08: the demonstration prices are raised; databases seeded with the
// original prices are updated once, keeping the prices a Manager has set.
describe('Demonstration price update', () => {
    let replSet;

    before(async () => {
        replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
        await mongoose.connect(replSet.getUri());

        await bootstrapProductCategories();
        await bootstrapAllergens();
        await bootstrapPizzaSizes();
        await bootstrapPizzaComponentTypes();
        await bootstrapProducts();
    }, { timeout: 120000 });

    beforeEach(() => BootstrapStateModel.deleteMany({ _id: bootstrapPriceUpdates.BOOTSTRAP_ID }));

    after(async () => {
        await mongoose.disconnect();
        await replSet?.stop();
    });

    test('a new database is seeded with the new prices, which the update leaves as they are', async () => {
        await bootstrapPriceUpdates();

        assert.deepEqual(await sizePrices('Traditional Dough'), [6.5, 8.5, 10.5]);
        assert.equal(await priceOf('Cola 33cl'), 2.8);
    });

    test('a database seeded with the original prices gets the new prices once', async () => {
        await setSizePrices('Traditional Dough', bootstrapPriceUpdates.ORIGINAL_SIZE_PRICES['Traditional Dough']);
        await setPrice('Tiramisu', bootstrapPriceUpdates.ORIGINAL_PRICES.Tiramisu);

        await bootstrapPriceUpdates();
        await bootstrapPriceUpdates();

        assert.deepEqual(await sizePrices('Traditional Dough'), [6.5, 8.5, 10.5]);
        assert.equal(await priceOf('Tiramisu'), 6.5);
    });

    test('prices a Manager has changed are left alone', async () => {
        await setSizePrices('Mozzarella', [1, 1.5, 9]);
        await setPrice('Lemon Sorbet', 3.25);

        await bootstrapPriceUpdates();

        assert.deepEqual(await sizePrices('Mozzarella'), [1, 1.5, 9]);
        assert.equal(await priceOf('Lemon Sorbet'), 3.25);
    });
});
