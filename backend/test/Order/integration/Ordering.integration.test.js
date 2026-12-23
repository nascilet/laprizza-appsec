'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { buildContainer } = require('../../../src/main/container');
const bootstrapProductCategories = require('../../../src/infrastructure/bootstrap/bootstrapProductCategories');
const bootstrapAllergens = require('../../../src/infrastructure/bootstrap/bootstrapAllergens');
const bootstrapPizzaSizes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaSizes');
const bootstrapPizzaComponentTypes = require('../../../src/infrastructure/bootstrap/bootstrapPizzaComponentTypes');
const bootstrapProducts = require('../../../src/infrastructure/bootstrap/bootstrapProducts');
const bootstrapPreparationTimingRules = require('../../../src/infrastructure/bootstrap/bootstrapPreparationTimingRules');
const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const OrderModel = require('../../../src/infrastructure/database/models/OrderModel');
const PizzaWorkItemModel = require('../../../src/infrastructure/database/models/PizzaWorkItemModel');
const DeliveryMarkerAssignmentModel = require('../../../src/infrastructure/database/models/DeliveryMarkerAssignmentModel');
const CounterModel = require('../../../src/infrastructure/database/models/CounterModel');
const ConflictError = require('../../../src/application/errors/ConflictError');
const ValidationError = require('../../../src/application/errors/ValidationError');

const ACCOUNT = { kind: 'ACCOUNT', customerNumber: 'CUS-000001', userId: 'user-1' };
const GUEST = { kind: 'GUEST' };

let keySequence = 0;
const nextKey = () => `test-key-${String(++keySequence).padStart(6, '0')}`;

async function productId(name) {
    const product = await ProductModel.findOne({ name }).lean();
    assert.ok(product, `missing demo product ${name}`);
    return product._id;
}

function rejectsWithCode(promise, code, ErrorType = ValidationError) {
    return assert.rejects(promise, error => {
        assert.ok(error instanceof ErrorType, `${error.name}: ${error.message}`);
        assert.equal(error.details?.[0]?.code ?? error.code, code);
        return true;
    });
}

describe('BCK12 - ordering with MongoDB transactions', () => {
    let replSet;
    let container;
    let submit;
    let quote;
    let ids;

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
        await bootstrapPreparationTimingRules();
        await Promise.all([OrderModel, PizzaWorkItemModel, DeliveryMarkerAssignmentModel].map(model => model.syncIndexes()));

        container = buildContainer();
        submit = container.resolve('submitOrderService');
        quote = container.resolve('quoteOrderService');

        ids = {
            margherita: await productId('Margherita'),
            cola: await productId('Cola 33cl'),
            traditionalDough: await productId('Traditional Dough'),
            wholemealDough: await productId('Wholemeal Dough'),
            tomatoSauce: await productId('Tomato Sauce'),
            mozzarella: await productId('Mozzarella'),
            pepperoni: await productId('Pepperoni'),
            mushrooms: await productId('Mushrooms')
        };
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (replSet) {
            await replSet.stop();
        }
    });

    beforeEach(async () => {
        await Promise.all([
            OrderModel.deleteMany({}),
            PizzaWorkItemModel.deleteMany({}),
            DeliveryMarkerAssignmentModel.deleteMany({})
        ]);
    });

    const margherita = (quantity = 1, pizzaSizeCode = 'MEDIUM') => ({
        kind: 'PREDEFINED', productId: ids.margherita, pizzaSizeCode, quantity
    });

    const table = markerCode => ({ type: 'TABLE', markerCode });

    describe('order-time snapshot and catalogue validation (AC1, AC2, AC5)', () => {
        test('a predefined pizza keeps recipe, size, component quantities, price and allergens', async () => {
            const { order } = await submit.execute(
                { items: [margherita(2)], fulfilment: table('M01'), idempotencyKey: nextKey() },
                { client: ACCOUNT }
            );

            const { pizza } = order.items[0];
            assert.equal(pizza.kind, 'PREDEFINED');
            assert.equal(pizza.name, 'Margherita');
            assert.equal(pizza.pizzaSizeCode, 'MEDIUM');
            assert.equal(pizza.doughUnits, 3);
            assert.deepEqual(pizza.components.map(c => c.name),
                ['Traditional Dough', 'Tomato Sauce', 'Mozzarella', 'Fresh Basil', 'Olive Oil']);
            assert.equal(pizza.components.find(c => c.name === 'Mozzarella').stockUnitsConsumed, 120);
            // Dough 8.50 + sauce 1.00 + mozzarella 2.00 + basil 0.60 + olive oil 0.40.
            assert.equal(pizza.unitPrice, 12.5);
            assert.ok(pizza.allergenCodes.includes('GLUTEN'));
            assert.ok(pizza.allergenCodes.includes('MILK'));
            assert.equal(order.totalPrice, 25);

            await ProductModel.updateOne(
                { _id: ids.mozzarella, 'componentSizeConfigurations.pizzaSizeCode': 'MEDIUM' },
                { $set: { 'componentSizeConfigurations.$.price': 9.99 } }
            );
            const stored = await container.resolve('orderRepository').findById(order.id);
            assert.equal(stored.items[0].pizza.unitPrice, pizza.unitPrice);
            await ProductModel.updateOne(
                { _id: ids.mozzarella, 'componentSizeConfigurations.pizzaSizeCode': 'MEDIUM' },
                { $set: { 'componentSizeConfigurations.$.price': 1.5 } }
            );
        });

        test('a personalized pizza follows the same component and cardinality rules', async () => {
            const result = await quote.execute({
                items: [{
                    kind: 'PERSONALIZED',
                    sourceProductId: ids.margherita,
                    components: [ids.traditionalDough, ids.tomatoSauce, ids.mozzarella, ids.pepperoni, ids.mushrooms],
                    pizzaSizeCode: 'LARGE',
                    quantity: 1
                }],
                fulfilment: { type: 'NON_TABLE' }
            });

            assert.equal(result.items[0].pizza.kind, 'PERSONALIZED');
            assert.equal(result.items[0].pizza.sourceProductId, ids.margherita);
            assert.equal(result.items[0].pizza.doughUnits, 4);

            await rejectsWithCode(quote.execute({
                items: [{
                    kind: 'PERSONALIZED',
                    components: [ids.traditionalDough, ids.wholemealDough, ids.tomatoSauce],
                    pizzaSizeCode: 'MEDIUM',
                    quantity: 1
                }],
                fulfilment: { type: 'NON_TABLE' }
            }), 'PIZZA_CONFIGURATION_INVALID');

            await rejectsWithCode(quote.execute({
                items: [{ kind: 'PERSONALIZED', components: [ids.tomatoSauce, ids.mozzarella], pizzaSizeCode: 'MEDIUM', quantity: 1 }],
                fulfilment: { type: 'NON_TABLE' }
            }), 'PIZZA_CONFIGURATION_INVALID');
        });

        test('rejects non-pizza items, unknown sizes and invalid quantities', async () => {
            await rejectsWithCode(quote.execute({
                items: [{ kind: 'PREDEFINED', productId: ids.cola, pizzaSizeCode: 'MEDIUM', quantity: 1 }],
                fulfilment: { type: 'NON_TABLE' }
            }), 'ITEM_NOT_PIZZA');

            await rejectsWithCode(quote.execute({
                items: [{ kind: 'PRODUCT', productId: ids.cola, quantity: 1 }],
                fulfilment: { type: 'NON_TABLE' }
            }), 'ITEM_NOT_PIZZA');

            await rejectsWithCode(quote.execute({
                items: [margherita(1, 'FAMILY')], fulfilment: { type: 'NON_TABLE' }
            }), 'SIZE_UNAVAILABLE');

            await rejectsWithCode(quote.execute({
                items: [margherita(0)], fulfilment: { type: 'NON_TABLE' }
            }), 'QUANTITY_INVALID');

            await rejectsWithCode(quote.execute({
                items: [margherita(15), margherita(15, 'LARGE')], fulfilment: { type: 'NON_TABLE' }
            }), 'TOO_MANY_PIZZAS');
        });

        test('a quote creates nothing and reserves no marker', async () => {
            await quote.execute({ items: [margherita(1)], fulfilment: table('M02') });

            assert.equal(await OrderModel.countDocuments(), 0);
            assert.equal(await PizzaWorkItemModel.countDocuments(), 0);
            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments(), 0);
        });

        test('stock never prevents an order: ingredients are assumed sufficient', async () => {
            const before = await ProductModel.findById(ids.mozzarella).lean();
            await ProductModel.updateOne({ _id: ids.mozzarella }, { $set: { 'stockInformation.stockUnits': 0 } });

            try {
                const { order } = await submit.execute(
                    { items: [margherita(2)], fulfilment: { type: 'NON_TABLE' }, idempotencyKey: nextKey() },
                    { client: ACCOUNT }
                );
                assert.equal(order.status, 'CONFIRMED');
            } finally {
                await ProductModel.updateOne({ _id: ids.mozzarella }, { $set: { stockInformation: before.stockInformation } });
            }
        });

        test('submission does not change stock (decision D12)', async () => {
            const before = await ProductModel.findById(ids.traditionalDough).lean();

            await submit.execute(
                { items: [margherita(3)], fulfilment: { type: 'NON_TABLE' }, idempotencyKey: nextKey() },
                { client: ACCOUNT }
            );

            const after = await ProductModel.findById(ids.traditionalDough).lean();
            assert.deepEqual(after.stockInformation, before.stockInformation);
        });
    });

    describe('atomic marker reservation (AC4)', () => {
        test('of ten simultaneous submissions with the same marker only one is accepted', async () => {
            const results = await Promise.allSettled(Array.from({ length: 10 }, () => submit.execute(
                { items: [margherita(1)], fulfilment: table('M07'), idempotencyKey: nextKey() },
                { client: GUEST }
            )));

            const accepted = results.filter(result => result.status === 'fulfilled');
            const rejected = results.filter(result => result.status === 'rejected');

            assert.equal(accepted.length, 1);
            assert.equal(rejected.length, 9);
            assert.ok(rejected.every(result =>
                result.reason instanceof ConflictError && result.reason.code === 'MARKER_IN_USE'));
            assert.equal(await OrderModel.countDocuments(), 1);
            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments({ markerCode: 'M07', status: 'ACTIVE' }), 1);
            assert.equal(await PizzaWorkItemModel.countDocuments(), 1);
        });

        test('simultaneous retries of one submission create one order, one reservation and one queue entry', async () => {
            const key = nextKey();
            const results = await Promise.all(Array.from({ length: 5 }, () => submit.execute(
                { items: [margherita(2)], fulfilment: table('M08'), idempotencyKey: key },
                { client: ACCOUNT }
            )));

            assert.equal(results.filter(result => result.created).length, 1);
            assert.equal(new Set(results.map(result => result.order.id)).size, 1);
            assert.equal(new Set(results.map(result => result.order.confirmedAt.getTime())).size, 1);
            assert.equal(await OrderModel.countDocuments(), 1);
            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments(), 1);
            assert.equal(await PizzaWorkItemModel.countDocuments(), 2);
        });

        test('a failed submission leaves no reservation behind', async () => {
            await rejectsWithCode(submit.execute(
                { items: [margherita(1, 'FAMILY')], fulfilment: table('M09'), idempotencyKey: nextKey() },
                { client: ACCOUNT }
            ), 'SIZE_UNAVAILABLE');

            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments(), 0);
        });
    });

    describe('groups, completion and marker reuse (AC5, BCK18)', () => {
        test('the marker is released only when every pizza of the order is completed', async () => {
            const start = container.resolve('startPizzaWorkItemService');
            const complete = container.resolve('completePizzaWorkItemService');

            const first = await submit.execute(
                { items: [margherita(2)], fulfilment: table('M10'), idempotencyKey: nextKey() },
                { client: ACCOUNT }
            );
            const [pizzaA, pizzaB] = first.workItems;

            await start.execute({ workItemId: pizzaA.id });
            assert.equal((await OrderModel.findById(first.order.id).lean()).status, 'IN_PREPARATION');

            const partial = await complete.execute({ workItemId: pizzaA.id });
            assert.equal(partial.releasedMarker, null);
            assert.equal(partial.order.status, 'IN_PREPARATION');

            await rejectsWithCode(submit.execute(
                { items: [margherita(1)], fulfilment: table('M10'), idempotencyKey: nextKey() },
                { client: GUEST }
            ), 'MARKER_IN_USE', ConflictError);

            await start.execute({ workItemId: pizzaB.id });
            const done = await complete.execute({ workItemId: pizzaB.id });
            assert.equal(done.order.status, 'READY');
            assert.equal(done.releasedMarker.markerCode, 'M10');

            const second = await submit.execute(
                { items: [margherita(1)], fulfilment: table('M10'), idempotencyKey: nextKey() },
                { client: GUEST }
            );

            assert.notEqual(second.order.serviceGroupId, first.order.serviceGroupId);
            const history = await container.resolve('deliveryMarkerAssignmentRepository').findByMarkerCode('M10');
            assert.deepEqual(history.map(item => [item.orderId, item.status]), [
                [second.order.id, 'ACTIVE'],
                [first.order.id, 'RELEASED']
            ]);

            const pizzasOfFirst = await container.resolve('pizzaWorkItemRepository').findByOrderId(first.order.id);
            assert.deepEqual(pizzasOfFirst.map(item => item.status), ['COMPLETED', 'COMPLETED']);
        });

        test('invalid transitions are rejected', async () => {
            const start = container.resolve('startPizzaWorkItemService');
            const complete = container.resolve('completePizzaWorkItemService');
            const { workItems } = await submit.execute(
                { items: [margherita(1)], fulfilment: { type: 'NON_TABLE' }, idempotencyKey: nextKey() },
                { client: ACCOUNT }
            );

            await rejectsWithCode(complete.execute({ workItemId: workItems[0].id }), 'INVALID_TRANSITION', ConflictError);
            await start.execute({ workItemId: workItems[0].id });
            await rejectsWithCode(start.execute({ workItemId: workItems[0].id }), 'INVALID_TRANSITION', ConflictError);
        });

        test('a Manager can release a blocked marker with a reason', async () => {
            await submit.execute(
                { items: [margherita(1)], fulfilment: table('M11'), idempotencyKey: nextKey() },
                { client: ACCOUNT }
            );

            const released = await container.resolve('releaseDeliveryMarkerService').execute(
                { markerCode: 'M11', reason: 'Cliente saiu sem esperar' },
                { userId: 'manager-1' }
            );

            assert.equal(released.status, 'RELEASED');
            assert.equal(released.releasedBy, 'manager-1');
            assert.equal(await DeliveryMarkerAssignmentModel.countDocuments({ markerCode: 'M11', status: 'ACTIVE' }), 0);
        });
    });

    describe('preparation queue (AC6, AC7)', () => {
        test('pizzas enter the queue with a strictly increasing acceptance sequence', async () => {
            const counter = await CounterModel.findById('sequence:pizzaAcceptance').lean();
            const base = counter?.value ?? 0;

            const first = await submit.execute(
                { items: [margherita(2)], fulfilment: { type: 'NON_TABLE' }, idempotencyKey: nextKey() },
                { client: ACCOUNT }
            );
            const second = await submit.execute(
                { items: [margherita(1)], fulfilment: table('M12'), idempotencyKey: nextKey() },
                { client: GUEST }
            );

            const feed = await container.resolve('pizzaWorkItemRepository').search({ statuses: ['PENDING'] });

            assert.deepEqual(feed.map(item => item.acceptanceSequence), [base + 1, base + 2, base + 3]);
            assert.deepEqual(feed.map(item => item.orderId), [first.order.id, first.order.id, second.order.id]);
            assert.equal(feed[2].markerCode, 'M12');
            assert.equal(feed[2].serviceGroupId, second.order.orderNumber);

            const times = feed.map(item => item.confirmedAt.getTime());
            assert.deepEqual(times, [...times].sort((a, b) => a - b));

            const afterCursor = await container.resolve('pizzaWorkItemRepository').search({ afterSequence: base + 2 });
            assert.deepEqual(afterCursor.map(item => item.id), [second.workItems[0].id]);
        });
    });
});
