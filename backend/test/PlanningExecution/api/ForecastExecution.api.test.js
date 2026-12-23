const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { createSecurity } = require('../../helpers/security');
const { UuidIdGenerator } = require('../../helpers/ports');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const ConsumptionForecastModel = require('../../../src/infrastructure/database/models/ConsumptionForecastModel');
const PlanningExecutionModel = require('../../../src/infrastructure/database/models/PlanningExecutionModel');
const SupplierScenarioModel = require('../../../src/infrastructure/database/models/SupplierScenarioModel');
const MongoProductRepository = require('../../../src/infrastructure/database/repositories/MongoProductRepository');
const MongoConsumptionForecastRepository = require(
    '../../../src/infrastructure/database/repositories/MongoConsumptionForecastRepository'
);
const MongoPlanningExecutionRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPlanningExecutionRepository'
);
const MongoSupplierScenarioRepository = require(
    '../../../src/infrastructure/database/repositories/MongoSupplierScenarioRepository'
);

const ConsumptionForecast = require('../../../src/domain/consumptionForecast/ConsumptionForecast');
const SupplierScenario = require('../../../src/domain/supplier/SupplierScenario');
const PlanningExecution = require('../../../src/domain/planningExecution/PlanningExecution');
const PlanningError = require('../../../src/application/errors/PlanningError');
const UpdateConsumptionForecastService = require(
    '../../../src/application/consumptionForecast/UpdateConsumptionForecastService'
);
const ExecuteConsumptionForecastService = require(
    '../../../src/application/planningExecution/ExecuteConsumptionForecastService'
);
const GetPlanningExecutionService = require(
    '../../../src/application/planningExecution/GetPlanningExecutionService'
);
const SearchPlanningExecutionsService = require(
    '../../../src/application/planningExecution/SearchPlanningExecutionsService'
);
const PlanningExecutionController = require('../../../src/presentation/controllers/PlanningExecutionController');
const createPlanningExecutionRoutes = require('../../../src/presentation/routes/planningExecution.routes');
const errorHandler = require('../../../src/presentation/middleware/error.middleware');
const { ROLES } = require('../../../src/domain/user/Role');

const WATER_ID = crypto.randomUUID();
const MANAGER_ID = '6acfe0373706541a30c88eab';

const RESULT = Object.freeze({
    days: [{ date: '2026-12-04', requirements: [{ itemId: WATER_ID, quantity: 30 }] }],
    purchaseProposals: [{ itemId: WATER_ID, supplierId: 'SUP-A', quantity: 10, deliveryDate: '2026-12-03' }],
    remainingStock: [{ itemId: WATER_ID, quantity: 0 }],
    calculation: { id: 'calc-1', type: 'REQUIREMENTS' }
});

// Execution through the AI service cannot be driven from Postman without the
// Prolog service, so these tests replace AI05 with a controllable fake.
describe('WEB07 - Forecast executions', () => {
    let mongoServer;
    let app;
    let calculate;
    let forecastRepository;
    let forecastId;
    const tokens = {};

    const as = (call, role) => role ? call.set('Cookie', `laprizza_session=${tokens[role]}`) : call;
    const execute = (body = {}, role = ROLES.MANAGER, id = forecastId) =>
        as(request(app).post(`/api/consumption-forecasts/${id}/executions`), role).send(body);
    const get = (path, role = ROLES.MANAGER) => as(request(app).get(path), role);

    before(async () => {
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'web07-execution-test-secret';

        mongoServer = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
        await mongoose.connect(mongoServer.getUri());
        await PlanningExecutionModel.init();

        for (const role of Object.values(ROLES)) {
            const user = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
                name: `Test ${role}`,
                email: `${role.toLowerCase()}-web07@example.com`,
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

        forecastRepository = new MongoConsumptionForecastRepository();
        const productRepository = new MongoProductRepository();
        const executionRepository = new MongoPlanningExecutionRepository();

        const controller = new PlanningExecutionController({
            executeConsumptionForecastService: new ExecuteConsumptionForecastService(
                forecastRepository,
                productRepository,
                new MongoSupplierScenarioRepository(),
                executionRepository,
                { execute: (...args) => calculate(...args) },
                new UuidIdGenerator()
            ),
            getPlanningExecutionService: new GetPlanningExecutionService(executionRepository),
            searchPlanningExecutionsService: new SearchPlanningExecutionsService(executionRepository)
        });

        app = express();
        app.use(express.json());
        app.use('/api', createPlanningExecutionRoutes(controller, createSecurity().routeGuards));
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
            ConsumptionForecastModel.deleteMany({}),
            PlanningExecutionModel.deleteMany({}),
            SupplierScenarioModel.deleteMany({})
        ]);

        calculate = async () => structuredClone(RESULT);

        await ProductModel.create({
            _id: WATER_ID,
            name: 'Water',
            description: 'Bottle',
            categoryCode: 'category',
            isSellable: true,
            sellingInformation: { price: 1.2, stockUnitsConsumed: 1 },
            stockInformation: { stockUnits: 48 },
            productionMode: 'PURCHASED'
        });

        forecastId = new mongoose.Types.ObjectId().toString();
        await forecastRepository.create(new ConsumptionForecast({
            id: forecastId,
            name: 'Weekend',
            startDate: '2026-12-04',
            endDate: '2026-12-05',
            entries: [
                { date: '2026-12-04', productId: WATER_ID, quantity: 30 },
                { date: '2026-12-05', productId: WATER_ID, quantity: 12 }
            ]
        }));
    });

    const stockOfWater = async () =>
        (await ProductModel.findById(WATER_ID).lean()).stockInformation.stockUnits;

    // Supplier scenarios are only stored once confirmed (AI02 / WEB07).
    const confirmedScenario = async () => {
        const { scenario } = SupplierScenario.fromDocument({
            name: 'Fornecedores',
            source: 'LLM_ASSISTED',
            suppliers: [{ id: 'SUP-A' }, { id: 'SUP-B' }],
            products: [{
                productId: WATER_ID,
                offers: [
                    { supplierId: 'SUP-A', priceEur: 5, stockUnits: 10, leadTimeDays: 1 },
                    { supplierId: 'SUP-B', priceEur: 4, stockUnits: 10, leadTimeDays: 3 }
                ]
            }]
        }, { id: crypto.randomUUID() });

        scenario.confirm(MANAGER_ID, new Date());

        return new MongoSupplierScenarioRepository().create(scenario);
    };

    test('a completed execution keeps the result and every input used', async () => {
        const scenario = await confirmedScenario();
        let request = null;
        calculate = async body => { request = body; return structuredClone(RESULT); };

        const response = await execute({ referenceDate: '2026-12-01', supplierScenarioId: scenario.id });

        assert.equal(response.status, 201);
        const execution = response.body;

        // The planning service reads the datasets kept in the execution (AI06).
        assert.deepEqual(request, { forecastId: execution.id, referenceDate: '2026-12-01' });
        assert.equal(execution.result.calculation?.forecastId ?? forecastId, forecastId);
        assert.equal(execution.status, 'COMPLETED');
        assert.equal(execution.forecastVersion, 1);
        assert.deepEqual(execution.result.purchaseProposals, RESULT.purchaseProposals);
        assert.deepEqual(execution.inputs.forecast.entries.map(e => e.quantity), [30, 12]);
        assert.deepEqual(execution.inputs.stockSnapshot.items, [{ productId: WATER_ID, stockUnits: 48 }]);
        assert.match(execution.inputs.bom.version, /^[a-f0-9]{64}$/);
        assert.equal(execution.inputs.supplierScenario.id, scenario.id);
        assert.equal(execution.inputs.supplierScenario.version, scenario.version);
        assert.equal(execution.simulated, true);
        assert.ok(execution.finishedAt);
    });

    test('stored stock is never changed by an execution', async () => {
        const response = await execute();

        assert.equal(response.status, 201);
        assert.equal(await stockOfWater(), 48);
    });

    test('editing the forecast does not change an earlier execution', async () => {
        const first = (await execute()).body;

        await new UpdateConsumptionForecastService(forecastRepository, { validate: async () => {} })
            .execute(forecastId, {
                name: 'Weekend (revised)',
                startDate: '2026-12-04',
                endDate: '2026-12-05',
                entries: [{ date: '2026-12-04', productId: WATER_ID, quantity: 99 }]
            });

        const second = (await execute()).body;
        const stored = (await get(`/api/planning-executions/${first.id}`)).body;

        assert.equal(stored.forecastVersion, 1);
        assert.equal(stored.inputs.forecast.name, 'Weekend');
        assert.deepEqual(stored.inputs.forecast.entries.map(e => e.quantity), [30, 12]);
        assert.equal(second.forecastVersion, 2);
    });

    test('a second execution of the same forecast while one is running is rejected (409)', async () => {
        let release;
        calculate = () => new Promise(resolve => { release = () => resolve(structuredClone(RESULT)); });

        const first = execute();
        const firstResponse = first.then(response => response);

        // Wait until the first execution is stored as RUNNING.
        for (let i = 0; i < 100 && !(await PlanningExecutionModel.exists({ status: 'RUNNING' })); i++) {
            await new Promise(resolve => setTimeout(resolve, 20));
        }

        const progress = await get(`/api/planning-executions?forecastId=${forecastId}`);
        assert.equal(progress.body.executions[0].status, 'RUNNING');

        const duplicate = await execute();
        assert.equal(duplicate.status, 409);

        release();
        calculate = async () => structuredClone(RESULT);
        assert.equal((await firstResponse).status, 201);
        assert.equal(await PlanningExecutionModel.countDocuments({ forecastId }), 1);

        // Once finished, the forecast can be executed again.
        assert.equal((await execute()).status, 201);
    });

    test('an AI service error is returned and recorded as a failed execution', async () => {
        calculate = async () => {
            throw new PlanningError(
                PlanningError.KINDS.MISSING_INFORMATION,
                'MISSING_INFORMATION',
                'Produto sem BOM.',
                ['water: no BOM']
            );
        };

        const response = await execute();

        assert.equal(response.status, 422);
        assert.equal(response.body.code, 'MISSING_INFORMATION');

        const list = (await get(`/api/planning-executions?forecastId=${forecastId}`)).body;
        assert.equal(list.count, 1);
        assert.equal(list.executions[0].status, 'FAILED');
        assert.deepEqual(list.executions[0].error, {
            code: 'MISSING_INFORMATION',
            message: 'Produto sem BOM.',
            problems: ['water: no BOM']
        });
        assert.equal(await stockOfWater(), 48);
    });

    test('service unavailable is recorded and reported (503)', async () => {
        calculate = async () => {
            throw new PlanningError(PlanningError.KINDS.UNAVAILABLE, 'PLANNING_UNAVAILABLE', 'Indisponível.');
        };

        const response = await execute();

        assert.equal(response.status, 503);
        assert.equal(response.body.code, 'PLANNING_UNAVAILABLE');
        assert.equal((await PlanningExecutionModel.findOne({ forecastId }).lean()).status, 'FAILED');
    });

    test('an interrupted RUNNING execution does not block the forecast', async () => {
        const old = new Date(Date.now() - PlanningExecution.STALE_AFTER_MS - 1000);

        await PlanningExecutionModel.create({
            _id: new mongoose.Types.ObjectId().toString(),
            forecastId,
            referenceDate: '2026-12-01',
            status: 'RUNNING',
            inputs: {
                forecast: { id: forecastId, version: 1, name: 'Weekend', entries: [] },
                stockSnapshot: { capturedAt: old, items: [] },
                bom: { version: 'x', capturedAt: old }
            },
            startedAt: old
        });

        const response = await execute();
        assert.equal(response.status, 201);

        const statuses = (await PlanningExecutionModel.find({ forecastId }).lean()).map(e => e.status).sort();
        assert.deepEqual(statuses, ['COMPLETED', 'FAILED']);
    });

    test('unknown forecast or supplier scenario (404) and invalid input (400)', async () => {
        const unknown = crypto.randomUUID();

        assert.equal((await execute({}, ROLES.MANAGER, unknown)).status, 404);
        assert.equal((await execute({ supplierScenarioId: unknown })).status, 404);


        assert.equal((await execute({ referenceDate: '2026-02-30' })).status, 400);
        assert.equal((await execute({}, ROLES.MANAGER, 'not%20an%20id')).status, 400);
        assert.equal(await PlanningExecutionModel.countDocuments({}), 0);
    });

    test('only the Manager can execute forecasts and consult executions', async () => {
        assert.equal((await execute({}, null)).status, 401);
        assert.equal((await get('/api/planning-executions', null)).status, 401);

        for (const role of [ROLES.ADMINISTRATOR, ROLES.STAFF, ROLES.CUSTOMER]) {
            assert.equal((await execute({}, role)).status, 403, role);
            assert.equal((await get('/api/planning-executions', role)).status, 403, role);
        }

        assert.equal(await PlanningExecutionModel.countDocuments({}), 0);
    });
});
