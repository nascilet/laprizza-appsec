'use strict';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startFullApp } = require('../../helpers/fullApp');
const bootstrapProductCategories = require('../../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const PizzaSizeModel = require('../../../src/infrastructure/database/models/PizzaSizeModel');

const NO_LIMIT = { submission: (req, res, next) => next(), quote: (req, res, next) => next() };

// WEB08: the options a client uses to personalize a pizza, without an account.
describe('WEB08 - pizza builder options API', () => {
    let context;
    let app;

    before(async () => {
        context = await startFullApp({ overrides: { orderRateLimitMiddleware: NO_LIMIT } });
        app = context.app;
        await bootstrapProductCategories();
        await bootstrapAllergens();
        await bootstrapPizzaSizes();
        await bootstrapPizzaComponentTypes();
        await bootstrapProducts();
        await bootstrapPreparationTimingRules();
    }, { timeout: 120000 });

    after(() => context?.stop());

    test('lists sizes, component types with their cardinality and active components by size', async () => {
        const response = await request(app).get('/api/catalogue/pizza-builder');

        assert.equal(response.status, 200);
        const { pizzaSizes, componentTypes, components } = response.body;

        assert.ok(pizzaSizes.some(size => size.code === 'MEDIUM'));
        const dough = componentTypes.find(type => type.code === 'BASE_DOUGH');
        assert.ok(dough);
        assert.equal(typeof dough.minComponents, 'number');
        assert.ok(components.length > 0);

        for (const component of components) {
            assert.ok(componentTypes.some(type => type.code === component.pizzaComponentTypeCode), component.name);
            assert.ok(component.sizes.length > 0);
            component.sizes.forEach(size => assert.equal(typeof size.price, 'number'));
        }

        const text = JSON.stringify(response.body);
        for (const internal of ['stockUnits', 'stockUnitsConsumed', 'supplier', 'recipe']) {
            assert.equal(text.includes(internal), false, internal);
        }
    });

    test('leaves out inactive components', async () => {
        const component = await ProductModel.findOne({ pizzaComponentTypeCode: 'TOPPING', active: true }).lean();
        await ProductModel.updateOne({ _id: component._id }, { active: false });

        try {
            const response = await request(app).get('/api/catalogue/pizza-builder');

            assert.equal(response.body.components.some(c => c.id === component._id), false);
        } finally {
            await ProductModel.updateOne({ _id: component._id }, { active: true });
        }
    });

    test('leaves out a size in which no valid pizza can be built', async () => {
        // A size with a topping but no dough: the mandatory dough cannot be chosen.
        await PizzaSizeModel.create({ _id: 'NO_DOUGH', name: 'No dough' });
        const topping = await ProductModel.findOne({ pizzaComponentTypeCode: 'TOPPING', active: true }).lean();
        const configuration = { ...topping.componentSizeConfigurations[0], pizzaSizeCode: 'NO_DOUGH' };
        await ProductModel.updateOne({ _id: topping._id }, { $push: { componentSizeConfigurations: configuration } });

        try {
            const { pizzaSizes, components } = (await request(app).get('/api/catalogue/pizza-builder')).body;

            assert.equal(pizzaSizes.some(size => size.code === 'NO_DOUGH'), false);
            assert.ok(pizzaSizes.some(size => size.code === 'MEDIUM'));
            assert.equal(components.some(c => c.sizes.some(size => size.code === 'NO_DOUGH')), false);
        } finally {
            await ProductModel.updateOne(
                { _id: topping._id },
                { $pull: { componentSizeConfigurations: { pizzaSizeCode: 'NO_DOUGH' } } }
            );
            await PizzaSizeModel.deleteOne({ _id: 'NO_DOUGH' });
        }
    });

    test('a size disappears when its only dough is deactivated and returns when reactivated', async () => {
        const doughs = await ProductModel.find({ pizzaComponentTypeCode: 'BASE_DOUGH', active: true }).lean();
        const inSmall = doughs.filter(dough =>
            dough.componentSizeConfigurations.some(configuration => configuration.pizzaSizeCode === 'SMALL'));
        await ProductModel.updateMany({ _id: { $in: inSmall.map(dough => dough._id) } }, { active: false });

        try {
            const without = (await request(app).get('/api/catalogue/pizza-builder')).body;
            assert.equal(without.pizzaSizes.some(size => size.code === 'SMALL'), false);
        } finally {
            await ProductModel.updateMany({ _id: { $in: inSmall.map(dough => dough._id) } }, { active: true });
        }

        const restored = (await request(app).get('/api/catalogue/pizza-builder')).body;
        assert.ok(restored.pizzaSizes.some(size => size.code === 'SMALL'));
    });

    test('a pizza made only from these options can be quoted as a personalized pizza', async () => {
        const { componentTypes, components } = (await request(app).get('/api/catalogue/pizza-builder')).body;
        const inMedium = components.filter(component => component.sizes.some(size => size.code === 'MEDIUM'));

        // The minimum of each type, with the first components offered in MEDIUM.
        const chosen = componentTypes.flatMap(type => inMedium
            .filter(component => component.pizzaComponentTypeCode === type.code)
            .slice(0, Math.max(type.minComponents, type.code === 'TOPPING' ? 1 : 0))
            .map(component => component.id));

        const quote = await request(app).post('/api/orders/quote').send({
            items: [{ kind: 'PERSONALIZED', components: chosen, pizzaSizeCode: 'MEDIUM', quantity: 2 }],
            fulfilment: { type: 'NON_TABLE' }
        });

        assert.equal(quote.status, 200, JSON.stringify(quote.body));
        assert.equal(quote.body.pizzaCount, 2);

        const expected = chosen
            .map(id => inMedium.find(component => component.id === id).sizes.find(size => size.code === 'MEDIUM').price)
            .reduce((total, price) => total + Math.round(price * 100), 0) * 2 / 100;
        assert.equal(quote.body.totalPrice, expected);
    });
});
