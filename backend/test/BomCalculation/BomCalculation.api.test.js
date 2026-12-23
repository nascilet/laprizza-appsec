'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { createSecurity } = require('../helpers/security');
const { UuidIdGenerator } = require('../helpers/ports');

const UserModel = require('../../src/infrastructure/database/models/UserModel');
const ProductModel = require('../../src/infrastructure/database/models/ProductModel');
const PizzaSizeModel = require('../../src/infrastructure/database/models/PizzaSizeModel');
const BomCalculationModel = require('../../src/infrastructure/database/models/BomCalculationModel');
const MongoProductRepository = require('../../src/infrastructure/database/repositories/MongoProductRepository');
const MongoPizzaSizeRepository = require('../../src/infrastructure/database/repositories/MongoPizzaSizeRepository');
const MongoOrderRepository = require('../../src/infrastructure/database/repositories/MongoOrderRepository');
const OrderModel = require('../../src/infrastructure/database/models/OrderModel');
const Order = require('../../src/domain/order/Order');
const MongoBomCalculationRepository = require(
    '../../src/infrastructure/database/repositories/MongoBomCalculationRepository'
);
const JsonPlanningScenarioRepository = require(
    '../../src/infrastructure/planning/repositories/JsonPlanningScenarioRepository'
);

const Product = require('../../src/domain/product/Product');
const PlanningError = require('../../src/application/errors/PlanningError');
const ForecastEntryReferenceValidator = require(
    '../../src/application/consumptionForecast/ForecastEntryReferenceValidator'
);
const CreateBomCalculationService = require('../../src/application/bomCalculation/CreateBomCalculationService');
const GetBomCalculationService = require('../../src/application/bomCalculation/GetBomCalculationService');
const SearchBomCalculationsService = require('../../src/application/bomCalculation/SearchBomCalculationsService');
const ConfirmBomConsumptionService = require('../../src/application/bomCalculation/ConfirmBomConsumptionService');
const ListBomDemoScenariosService = require('../../src/application/bomCalculation/ListBomDemoScenariosService');
const GetPlanningDatasetService = require('../../src/application/planning/GetPlanningDatasetService');
const BomCalculationController = require('../../src/presentation/controllers/BomCalculationController');
const createBomCalculationRoutes = require('../../src/presentation/routes/bomCalculation.routes');
const errorHandler = require('../../src/presentation/middleware/error.middleware');
const { ROLES } = require('../../src/domain/user/Role');

const MEDIUM = 'MEDIUM';
const LARGE = 'LARGE';
const FLOUR = crypto.randomUUID();
const DOUGH = crypto.randomUUID();
const CHEESE = crypto.randomUUID();
const PIZZA = crypto.randomUUID();

// Ten medium margheritas: dough 4 in stock, 6 produced (360 flour, 300 in
// stock -> 60 to replenish), 800 cheese of 2000.
const SHORT_RESULT = {
    calculation: { type: 'BOM', simulation: true, source: 'SIMULATED', snapshotId: 'bom-x' },
    orders: [],
    items: [
        { itemId: DOUGH, required: 10, available: 4, withdrawn: 4, produced: 6, remaining: 0, replenishment: 0 },
        { itemId: FLOUR, required: 360, available: 300, withdrawn: 300, produced: 0, remaining: 0, replenishment: 60 },
        { itemId: CHEESE, required: 800, available: 2000, withdrawn: 800, produced: 0, remaining: 1200, replenishment: 0 }
    ],
    warnings: []
};

// Two medium margheritas: everything from stock.
const ENOUGH_RESULT = {
    ...SHORT_RESULT,
    items: [
        { itemId: DOUGH, required: 2, available: 4, withdrawn: 2, produced: 0, remaining: 2, replenishment: 0 },
        { itemId: CHEESE, required: 160, available: 2000, withdrawn: 160, produced: 0, remaining: 1840, replenishment: 0 }
    ]
};

let orderSequence = 0;

// A confirmed BCK12 order of medium pizzas with the dough and the cheese.
async function actualOrder(quantity) {
    const order = Order.confirm({
        id: crypto.randomUUID(),
        orderNumber: `ORD-${String(++orderSequence).padStart(6, '0')}`,
        client: { kind: 'GUEST', accessTokenHash: 'a'.repeat(64) },
        fulfilment: { type: 'NON_TABLE' },
        items: [{
            lineNo: 1,
            quantity,
            pizza: {
                kind: 'PERSONALIZED',
                name: 'Pizza personalizada',
                pizzaSizeCode: MEDIUM,
                sizeName: 'Medium',
                doughUnits: 1,
                components: [
                    { productId: DOUGH, name: 'Dough', pizzaComponentTypeCode: 'BASE_DOUGH', stockUnitsConsumed: 1, unitPrice: 1 },
                    { productId: CHEESE, name: 'Cheese', pizzaComponentTypeCode: 'CHEESE', stockUnitsConsumed: 80, unitPrice: 1 }
                ]
            }
        }],
        submission: { scope: 'GUEST', key: crypto.randomUUID(), fingerprint: 'b'.repeat(64) },
        confirmedAt: new Date()
    });

    await new MongoOrderRepository().insert(order);

    return order.orderNumber;
}

const order = (quantity, extra = {}) => ({
    ...extra,
    items: [{ productId: PIZZA, pizzaSizeCode: MEDIUM, quantity }]
});

describe('AI01 - BOM calculations on the catalogue', () => {
    let mongoServer;
    let app;
    let calculateBom;
    let datasetService;
    let productRepository;
    const tokens = {};

    const as = (call, role) => role ? call.set('Cookie', `laprizza_session=${tokens[role]}`) : call;
    const create = (body, role = ROLES.MANAGER) =>
        as(request(app).post('/api/bom-calculations'), role).send(body);
    const confirm = (id, role = ROLES.MANAGER) =>
        as(request(app).post(`/api/bom-calculations/${id}/consumption`), role).send({});
    const get = (path, role = ROLES.MANAGER) => as(request(app).get(path), role);
    const stockOf = async id => (await ProductModel.findById(id).lean()).stockInformation.stockUnits;

    before(async () => {
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'ai01-bom-test-secret';

        mongoServer = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
        await mongoose.connect(mongoServer.getUri());

        for (const role of Object.values(ROLES)) {
            const user = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
                name: `Test ${role}`,
                email: `${role.toLowerCase()}-ai01@example.com`,
                passwordHash: 'test-hash',
                roles: [role],
                active: true,
                activatedAt: new Date()
            });

            tokens[role] = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
                expiresIn: '1h',
                jwtid: crypto.randomUUID()
            });
        }

        productRepository = new MongoProductRepository();
        const sizeRepository = new MongoPizzaSizeRepository();
        const calculationRepository = new MongoBomCalculationRepository();
        const scenarios = new JsonPlanningScenarioRepository();
        const settings = { planningDemoEnabled: true };

        datasetService = new GetPlanningDatasetService(scenarios, settings, null, calculationRepository);

        const controller = new BomCalculationController({
            createBomCalculationService: new CreateBomCalculationService(
                productRepository,
                calculationRepository,
                { calculateBom: (...args) => calculateBom(...args) },
                new ForecastEntryReferenceValidator(productRepository, sizeRepository),
                new UuidIdGenerator(),
                new MongoOrderRepository()
            ),
            getBomCalculationService: new GetBomCalculationService(calculationRepository),
            searchBomCalculationsService: new SearchBomCalculationsService(calculationRepository),
            confirmBomConsumptionService: new ConfirmBomConsumptionService(calculationRepository, productRepository),
            listBomDemoScenariosService: new ListBomDemoScenariosService(scenarios, settings)
        });

        app = express();
        app.use(express.json());
        app.use('/api/bom-calculations', createBomCalculationRoutes(controller, createSecurity().routeGuards));
        app.use(errorHandler);
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();
        if (mongoServer) {
            await mongoServer.stop();
        }
    });

    beforeEach(async () => {
        await Promise.all([
            ProductModel.deleteMany({}),
            PizzaSizeModel.deleteMany({}),
            BomCalculationModel.deleteMany({}),
            OrderModel.deleteMany({})
        ]);

        calculateBom = async () => structuredClone(SHORT_RESULT);

        await PizzaSizeModel.create([{ _id: MEDIUM, name: 'Medium' }, { _id: LARGE, name: 'Large' }]);

        const component = (id, name, extra) => new Product({
            id,
            name,
            description: name,
            categoryCode: 'ingredients',
            pizzaComponentTypeCode: 'type',
            ...extra
        });

        await productRepository.create(component(FLOUR, 'Flour', {
            stockInformation: { stockUnits: 300 },
            productionMode: 'PURCHASED'
        }));
        await productRepository.create(component(DOUGH, 'Dough', {
            stockInformation: { stockUnits: 4 },
            productionMode: 'INTERNAL',
            recipe: { items: [{ productId: FLOUR, quantity: 60 }] },
            componentSizeConfigurations: [{ pizzaSizeCode: MEDIUM, price: 1, stockUnitsConsumed: 1 }]
        }));
        await productRepository.create(component(CHEESE, 'Cheese', {
            stockInformation: { stockUnits: 2000 },
            productionMode: 'PURCHASED',
            componentSizeConfigurations: [{ pizzaSizeCode: MEDIUM, price: 1, stockUnitsConsumed: 80 }]
        }));
        await productRepository.create(new Product({
            id: PIZZA,
            name: 'Margherita',
            description: 'Margherita',
            categoryCode: 'pizzas',
            isSellable: true,
            defaultPizzaConfiguration: { components: [DOUGH, CHEESE] }
        }));
    });

    test('a simulation keeps the orders, the inputs and the result, and the planning service reads them', async () => {
        let sent = null;
        let datasets = null;
        calculateBom = async body => {
            sent = body;
            datasets = {
                forecasts: await datasetService.execute(body.scenarioId, 'forecasts'),
                bom: await datasetService.execute(body.scenarioId, 'bom')
            };
            return structuredClone(SHORT_RESULT);
        };

        const response = await create({ orders: [order(10)] });

        assert.equal(response.status, 201, JSON.stringify(response.body));
        const calculation = response.body;

        assert.deepEqual(sent, { calculationId: calculation.id, scenarioId: calculation.id });
        assert.equal(calculation.status, 'COMPLETED');
        assert.equal(calculation.mode, 'SIMULATION');
        assert.equal(calculation.simulated, true);
        assert.match(calculation.orders[0].orderId, /^SIM-/);
        assert.deepEqual(
            calculation.inputs.stockSnapshot.items.map(item => item.stockUnits).sort((a, b) => a - b),
            [4, 300, 2000]
        );
        assert.match(calculation.inputs.bom.version, /^[a-f0-9]{64}$/);
        assert.equal(calculation.inputs.planningDatasets, undefined);
        assert.equal(calculation.result.items.find(item => item.itemId === FLOUR).name, 'Flour');
        assert.equal(calculation.needsReplenishment, true);

        // AI06: the datasets are the catalogue data, with the order of each line.
        assert.equal(datasets.forecasts.source, 'SIMULATED');
        assert.deepEqual(datasets.forecasts.data.map(row => row.orderId), [calculation.orders[0].orderId]);
        assert.ok(datasets.bom.data.some(item => item.itemId === `${PIZZA}_${MEDIUM}`));
        assert.deepEqual(
            datasets.bom.data.find(item => item.itemId === DOUGH),
            { type: 'assembly', itemId: DOUGH, components: [{ itemId: FLOUR, quantity: 60 }] }
        );
        assert.equal(datasets.forecasts.snapshotId, datasets.bom.snapshotId);

        // Calculating never changes stock, and a simulation never can.
        assert.equal(await stockOf(FLOUR), 300);
        const refused = await confirm(calculation.id);
        assert.equal(refused.status, 409);
        assert.equal(await stockOf(DOUGH), 4);
    });

    test('a size that is not configured for every component of the pizza is rejected with its path', async () => {
        const response = await create({
            orders: [order(1), { items: [{ productId: PIZZA, pizzaSizeCode: LARGE, quantity: 2 }] }]
        });

        assert.equal(response.status, 400);
        assert.equal(response.body.details[0].path, 'orders[1].items[0].pizzaSizeCode');
        assert.equal(await BomCalculationModel.countDocuments(), 0);
    });

    test('an unknown product and invalid quantities are rejected', async () => {
        const unknown = await create({
            orders: [{ items: [{ productId: crypto.randomUUID(), pizzaSizeCode: MEDIUM, quantity: 1 }] }]
        });
        assert.equal(unknown.status, 400);
        assert.equal(unknown.body.details[0].path, 'orders[0].items[0].productId');

        assert.equal((await create({ orders: [order(0)] })).status, 400);
        assert.equal((await create({ orders: [] })).status, 400);
        assert.equal((await create({ orders: [order(1, { orderId: 'A' }), order(1, { orderId: 'A' })] })).status, 400);
    });

    test('errors reported by the planning service are recorded and explained', async () => {
        const problems = [{ code: 'CYCLIC_RECIPE', itemId: DOUGH, message: 'Receitas cíclicas.' }];
        calculateBom = async () => {
            throw new PlanningError(
                PlanningError.KINDS.MISSING_INFORMATION, 'MISSING_INFORMATION', 'Dados inválidos.', problems
            );
        };

        const response = await create({ orders: [order(1)] });
        assert.equal(response.status, 422);
        assert.deepEqual(response.body.problems ?? response.body.details, problems);

        const list = await get('/api/bom-calculations');
        assert.equal(list.body.calculations[0].status, 'FAILED');
        assert.equal(list.body.calculations[0].error.code, 'MISSING_INFORMATION');
    });

    test('operational consumption is withdrawn once, after an explicit confirmation', async () => {
        calculateBom = async () => structuredClone(ENOUGH_RESULT);

        const orderNumber = await actualOrder(2);
        const calculation = (await create({ mode: 'OPERATIONAL', orders: [{ orderId: orderNumber }] })).body;
        assert.equal(calculation.simulated, false);
        assert.equal(calculation.consumption, null);
        assert.equal(await stockOf(DOUGH), 4);

        const confirmed = await confirm(calculation.id);
        assert.equal(confirmed.status, 200);
        assert.deepEqual(
            confirmed.body.consumption.withdrawals.sort((a, b) => a.quantity - b.quantity),
            [{ productId: DOUGH, quantity: 2 }, { productId: CHEESE, quantity: 160 }]
        );
        assert.equal(await stockOf(DOUGH), 2);
        assert.equal(await stockOf(CHEESE), 1840);

        // Never twice: neither the same calculation nor the same order again.
        assert.equal((await confirm(calculation.id)).status, 409);
        const again = (await create({ mode: 'OPERATIONAL', orders: [{ orderId: orderNumber }] })).body;
        const repeated = await confirm(again.id);
        assert.equal(repeated.status, 409);
        assert.match(repeated.body.message, new RegExp(orderNumber));
        assert.equal(await stockOf(DOUGH), 2);
    });

    test('an actual order must bring its identifier, so it is never consumed twice', async () => {
        const response = await create({
            mode: 'OPERATIONAL',
            orders: [order(1, { orderId: 'T-1' }), order(1)]
        });

        assert.equal(response.status, 400);
        assert.equal(response.body.details[0].path, 'orders[1].orderId');
        assert.equal(await BomCalculationModel.countDocuments(), 0);
    });

    test('an operational calculation uses the composition frozen in the actual order (BCK12)', async () => {
        let bom = null;
        calculateBom = async body => {
            bom = await datasetService.execute(body.scenarioId, 'bom');
            return structuredClone(ENOUGH_RESULT);
        };
        const orderNumber = await actualOrder(2);

        const response = await create({ mode: 'OPERATIONAL', orders: [{ orderId: orderNumber }] });

        assert.equal(response.status, 201, JSON.stringify(response.body));
        assert.deepEqual(
            bom.data.find(item => item.itemId === `${orderNumber}-L1_${MEDIUM}`),
            {
                type: 'assembly',
                itemId: `${orderNumber}-L1_${MEDIUM}`,
                components: [{ itemId: DOUGH, quantity: 1 }, { itemId: CHEESE, quantity: 80 }]
            }
        );
    });

    test('an operational calculation only accepts existing orders and takes their pizzas from them', async () => {
        const unknown = await create({ mode: 'OPERATIONAL', orders: [{ orderId: 'ORD-999999' }] });
        assert.equal(unknown.status, 400);
        assert.equal(unknown.body.details[0].path, 'orders[0].orderId');

        const withItems = await create({ mode: 'OPERATIONAL', orders: [order(1, { orderId: await actualOrder(1) })] });
        assert.equal(withItems.status, 400);
        assert.equal(withItems.body.details[0].path, 'orders[0].items');

        const simulatedWithoutItems = await create({ orders: [{ orderId: 'S-1' }] });
        assert.equal(simulatedWithoutItems.status, 400);
        assert.equal(simulatedWithoutItems.body.details[0].path, 'orders[0].items');

        assert.equal(await BomCalculationModel.countDocuments(), 0);
    });

    test('problems are explained with the product names', async () => {
        calculateBom = async () => {
            throw new PlanningError(
                PlanningError.KINDS.MISSING_INFORMATION, 'MISSING_INFORMATION', 'Dados inválidos.',
                [{ code: 'UNKNOWN_ITEM', itemId: `${PIZZA}_${MEDIUM}`, message: `O item ${PIZZA}_${MEDIUM} usa ${DOUGH}.` }]
            );
        };

        const response = await create({ orders: [order(1)] });
        const [problem] = response.body.problems ?? response.body.details;

        assert.equal(problem.itemId, `${PIZZA}_${MEDIUM}`);
        assert.equal(problem.message, 'O item Margherita (MEDIUM) usa Dough.');
    });

    test('two simultaneous confirmations withdraw the stock only once', async () => {
        calculateBom = async () => structuredClone(ENOUGH_RESULT);
        const calculation = (await create({ mode: 'OPERATIONAL', orders: [{ orderId: await actualOrder(2) }] })).body;

        const answers = await Promise.all([confirm(calculation.id), confirm(calculation.id)]);

        assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
        assert.equal(await stockOf(DOUGH), 2);
    });

    test('an operational calculation with shortages cannot be confirmed', async () => {
        const calculation = (await create({ mode: 'OPERATIONAL', orders: [{ orderId: await actualOrder(10) }] })).body;

        const response = await confirm(calculation.id);
        assert.equal(response.status, 409);
        assert.equal(await stockOf(FLOUR), 300);
    });

    test('a calculation made on a stock that has since changed must be recalculated', async () => {
        calculateBom = async () => structuredClone(ENOUGH_RESULT);
        const calculation = (await create({ mode: 'OPERATIONAL', orders: [{ orderId: await actualOrder(2) }] })).body;

        await productRepository.adjustStock(CHEESE, -100);

        const response = await confirm(calculation.id);
        assert.equal(response.status, 409);
        assert.match(response.body.message, /Recalcule/);
        assert.equal(await stockOf(DOUGH), 4);
        assert.equal(await stockOf(CHEESE), 1900);
    });

    test('calculations can be listed and consulted', async () => {
        const first = (await create({ orders: [order(10)] })).body;

        const list = await get('/api/bom-calculations');
        assert.equal(list.status, 200);
        assert.equal(list.body.calculations[0].id, first.id);
        assert.equal(list.body.calculations[0].needsReplenishment, true);
        assert.equal(list.body.calculations[0].orders[0].pizzas, 10);

        const detail = await get(`/api/bom-calculations/${first.id}`);
        assert.equal(detail.body.result.items.length, 3);
        assert.equal((await get('/api/bom-calculations/aaaaaaaaaaaaaaaaaaaaaaaa')).status, 404);
    });

    test('demonstration scenarios are listed with their orders', async () => {
        const response = await get('/api/bom-calculations/demo-scenarios');

        assert.equal(response.status, 200);
        const pizzeria = response.body.scenarios.find(scenario => scenario.id === 'bom-pizzeria');
        assert.deepEqual(pizzeria.orderIds, ['order-lunch', 'order-dinner']);
        assert.ok(response.body.scenarios.some(scenario => scenario.id === 'bom-demo'));
    });

    test('only the Manager can calculate, consult and confirm', async () => {
        assert.equal((await create({ orders: [order(1)] }, null)).status, 401);

        for (const role of [ROLES.STAFF, ROLES.CUSTOMER, ROLES.ADMINISTRATOR]) {
            assert.equal((await create({ orders: [order(1)] }, role)).status, 403);
            assert.equal((await get('/api/bom-calculations', role)).status, 403);
            assert.equal((await confirm('aaaaaaaaaaaaaaaaaaaaaaaa', role)).status, 403);
        }
    });
});
