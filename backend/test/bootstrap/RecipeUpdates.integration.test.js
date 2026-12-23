const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const bootstrapProductCategories = require('../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapRecipeUpdates = require('../../src/infrastructure/bootstrap/bootstrapRecipeUpdates');

const ProductModel = require('../../src/infrastructure/database/models/ProductModel');
const AllergenModel = require('../../src/infrastructure/database/models/AllergenModel');
const BootstrapStateModel = require('../../src/infrastructure/database/models/BootstrapStateModel');

const COLLATION = { locale: 'en', strength: 2 };
const OLD = ['Gluten-Free Dough', 'Tomato Sauce', 'Vegan Cheese', 'Mushrooms', 'Green Peppers', 'Red Onion', 'Sweetcorn'];

async function idOf(name) {
    return (await ProductModel.findOne({ name }).collation(COLLATION).lean())._id;
}

async function namesOf(pizzaName) {
    const pizza = await ProductModel.findOne({ name: pizzaName }).lean();
    const names = [];

    for (const id of pizza.defaultPizzaConfiguration.components) {
        names.push((await ProductModel.findById(id).lean()).name);
    }

    return { names, description: pizza.description };
}

const namesOfVeganGarden = () => namesOf('Vegan Garden');

async function setRecipe(pizzaName, names, description) {
    const ids = [];

    for (const name of names) {
        ids.push(await idOf(name));
    }

    await ProductModel.updateOne(
        { name: pizzaName },
        { $set: { 'defaultPizzaConfiguration.components': ids, description } }
    );
}

const setVeganGarden = (names, description) => setRecipe('Vegan Garden', names, description);

// WEB08: the demonstration Vegan Garden gains rocket and cherry tomatoes; the
// Frutti di Mare gains mussels and squid, two new components.
describe('Demonstration recipe updates', () => {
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

    beforeEach(() => BootstrapStateModel.deleteMany({ _id: { $in: bootstrapRecipeUpdates.UPDATES.map(update => update.id) } }));

    after(async () => {
        await mongoose.disconnect();
        await replSet?.stop();
    });

    test('a new database is seeded with the new recipe, which the update leaves as it is', async () => {
        await bootstrapRecipeUpdates();

        const { names } = await namesOfVeganGarden();
        assert.deepEqual(names, [...OLD, 'Rocket', 'Cherry Tomatoes']);
    });

    test('a database seeded with the original recipe gains rocket and cherry tomatoes once', async () => {
        await setVeganGarden(OLD, 'Gluten-free base, tomato sauce, vegan cheese and vegetables.');

        await bootstrapRecipeUpdates();
        await bootstrapRecipeUpdates();

        const { names, description } = await namesOfVeganGarden();
        assert.deepEqual(names, [...OLD, 'Rocket', 'Cherry Tomatoes']);
        assert.equal(description, 'Gluten-free base, tomato sauce, vegan cheese, vegetables, rocket and cherry tomatoes.');
    });

    test('a recipe a Manager has changed is left alone', async () => {
        const changed = ['Gluten-Free Dough', 'Tomato Sauce', 'Vegan Cheese', 'Mushrooms'];
        await setVeganGarden(changed, 'Our own vegan pizza.');

        await bootstrapRecipeUpdates();

        const { names, description } = await namesOfVeganGarden();
        assert.deepEqual(names, changed);
        assert.equal(description, 'Our own vegan pizza.');
    });

    const OLD_FRUTTI = ['Traditional Dough', 'Tomato Sauce', 'Prawns', 'Fresh Basil', 'Olive Oil'];

    test('a database seeded before the seafood gains mussels and squid, created with their allergen', async () => {
        await setRecipe('Frutti di Mare', OLD_FRUTTI, 'Tomato sauce, prawns, fresh basil and olive oil.');
        await ProductModel.deleteMany({ name: { $in: ['Mussels', 'Squid Rings'] } });

        await bootstrapRecipeUpdates();

        const { names, description } = await namesOf('Frutti di Mare');
        assert.deepEqual(names, ['Traditional Dough', 'Tomato Sauce', 'Prawns', 'Mussels', 'Squid Rings', 'Fresh Basil', 'Olive Oil']);
        assert.equal(description, 'Tomato sauce, prawns, mussels, squid, fresh basil and olive oil.');

        const molluscs = (await AllergenModel.findOne({ name: 'Molluscs' }).lean())._id;
        for (const name of ['Mussels', 'Squid Rings']) {
            const component = await ProductModel.findOne({ name }).lean();
            assert.deepEqual(component.allergenCodes, [molluscs], name);
            assert.equal(component.componentSizeConfigurations.length, 3, name);
        }
    });

    test('a Frutti di Mare a Manager has changed is left alone', async () => {
        const changed = ['Traditional Dough', 'Tomato Sauce', 'Prawns'];
        await setRecipe('Frutti di Mare', changed, 'Only prawns.');

        await bootstrapRecipeUpdates();

        assert.deepEqual((await namesOf('Frutti di Mare')).names, changed);
    });
});
