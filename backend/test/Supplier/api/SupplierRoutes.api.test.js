const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../../src/domain/user/Role');
const Supplier = require('../../../src/domain/supplier/Supplier');
const SupplierScenario = require('../../../src/domain/supplier/SupplierScenario');
const ValidationError = require('../../../src/application/errors/ValidationError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const SupplierController = require('../../../src/presentation/controllers/SupplierController');
const SupplierScenarioController =
    require('../../../src/presentation/controllers/SupplierScenarioController');
const PlanningDatasetController =
    require('../../../src/presentation/controllers/PlanningDatasetController');
const createSupplierRoutes = require('../../../src/presentation/routes/supplier.routes');
const createSupplierScenarioRoutes =
    require('../../../src/presentation/routes/supplierScenario.routes');
const createPlanningRoutes = require('../../../src/presentation/routes/planning.routes');
const errorHandler = require('../../../src/presentation/middleware/error.middleware');
const { createSecurity } = require('../../helpers/security');
const { signSessionToken, sessionCookie, activeUserData } = require('../../helpers/session');
const { validDocument } = require('../fixtures');

const SCENARIO_ID = '6acfe0373706541a30c88e01';

function savedScenario() {
    const { scenario } = SupplierScenario.fromDocument(validDocument());
    scenario.confirm('6acfe0373706541a30c88eab', new Date('2026-11-20T10:00:00Z'));
    return new SupplierScenario({ ...scenario.toData(), id: SCENARIO_ID });
}

describe('WEB07 / AI02 - Supplier and supplier scenario API', () => {
    let mongoServer;
    let originalJwtSecret;
    let originalServiceToken;
    let managerToken;
    let staffToken;
    let managerId;
    let services;
    let app;

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        originalServiceToken = process.env.BACKEND_SERVICE_TOKEN;
        process.env.JWT_SECRET = 'supplier-api-test-secret';
        process.env.BACKEND_SERVICE_TOKEN = 'supplier-test-service-token';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const manager = await UserModel.create(
            activeUserData({ email: 'manager-supplier@example.com', roles: [ROLES.MANAGER] })
        );
        const staff = await UserModel.create(
            activeUserData({ email: 'staff-supplier@example.com', roles: [ROLES.STAFF] })
        );

        managerId = manager._id.toString();
        managerToken = signSessionToken({ sub: managerId });
        staffToken = signSessionToken({ sub: staff._id.toString() });
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }

        for (const [name, value] of [
            ['JWT_SECRET', originalJwtSecret],
            ['BACKEND_SERVICE_TOKEN', originalServiceToken]
        ]) {
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        }
    });

    beforeEach(() => {
        services = {
            createSupplierService: { execute: mock.fn(async body => new Supplier(body)) },
            getSupplierService: { execute: mock.fn(async id => new Supplier({ id })) },
            searchSuppliersService: { execute: mock.fn(async () => [new Supplier({ id: 'SUP-A' })]) },
            updateSupplierService: { execute: mock.fn(async (id, body) => new Supplier({ id, ...body })) },
            deleteSupplierService: { execute: mock.fn(async () => {}) },

            previewSupplierScenarioService: {
                execute: mock.fn(async () => ({ scenario: { confirmed: false }, suppliers: [] }))
            },
            createSupplierScenarioService: { execute: mock.fn(async () => savedScenario()) },
            reviseSupplierScenarioService: { execute: mock.fn(async () => savedScenario()) },
            getSupplierScenarioService: { execute: mock.fn(async () => savedScenario()) },
            searchSupplierScenariosService: { execute: mock.fn(async () => [savedScenario()]) },
            deleteSupplierScenarioService: { execute: mock.fn(async () => {}) },

            getSupplierScenarioPlanningOffersService: {
                execute: mock.fn(async () => ({ snapshotId: 's', data: [] }))
            }
        };

        const { routeGuards } = createSecurity();

        app = express();
        app.use(express.json());
        app.use('/api/suppliers', createSupplierRoutes(new SupplierController(services), routeGuards));
        app.use(
            '/api/supplier-scenarios',
            createSupplierScenarioRoutes(new SupplierScenarioController(services), routeGuards)
        );
        app.use('/api/planning', createPlanningRoutes(new PlanningDatasetController(services)));
        app.use(errorHandler);
    });

    const asManager = req => req.set('Cookie', sessionCookie(managerToken));

    // ---------- suppliers ----------

    test('a Manager creates a supplier', async () => {
        const response = await asManager(request(app).post('/api/suppliers'))
            .send({ id: 'SUP-A', name: 'Moagem' });

        assert.equal(response.status, 201);
        assert.deepEqual(response.body, { id: 'SUP-A', name: 'Moagem' });
        assert.equal(response.headers.location, '/api/suppliers/SUP-A');
    });

    test('supplier identifiers with invalid characters are rejected', async () => {
        const response = await asManager(request(app).post('/api/suppliers'))
            .send({ id: 'SUP A' });

        assert.equal(response.status, 400);
        assert.equal(services.createSupplierService.execute.mock.callCount(), 0);
    });

    test('Staff cannot manage suppliers', async () => {
        const response = await request(app)
            .get('/api/suppliers')
            .set('Cookie', sessionCookie(staffToken));

        assert.equal(response.status, 403);
    });

    test('lists, reads, renames and deletes suppliers', async () => {
        assert.equal((await asManager(request(app).get('/api/suppliers?text=SUP'))).body.count, 1);
        assert.equal((await asManager(request(app).get('/api/suppliers/SUP-A'))).body.id, 'SUP-A');
        assert.equal(
            (await asManager(request(app).patch('/api/suppliers/SUP-A')).send({ name: 'X' })).body.name,
            'X'
        );
        assert.equal((await asManager(request(app).delete('/api/suppliers/SUP-A'))).status, 204);
    });

    // ---------- supplier scenarios ----------

    test('preview validates an imported document without saving', async () => {
        const response = await asManager(request(app).post('/api/supplier-scenarios/preview'))
            .send({ scenario: validDocument() });

        assert.equal(response.status, 200);
        assert.equal(response.body.scenario.confirmed, false);
        assert.equal(services.createSupplierScenarioService.execute.mock.callCount(), 0);
    });

    test('validation problems are returned with their details', async () => {
        services.previewSupplierScenarioService.execute.mock.mockImplementation(async () => {
            throw new ValidationError('O cenário de fornecedores é inválido.', [
                "products[0].productId: o produto 'x' não existe",
                'products[0].offers[0]: o preço em euros (priceEur) é obrigatório'
            ]);
        });

        const response = await asManager(request(app).post('/api/supplier-scenarios/preview'))
            .send({ scenario: validDocument() });

        assert.equal(response.status, 400);
        assert.equal(response.body.details.length, 2);
    });

    test('creating a scenario requires the confirmed flag', async () => {
        const response = await asManager(request(app).post('/api/supplier-scenarios'))
            .send({ scenario: validDocument() });

        assert.equal(response.status, 400);
        assert.equal(services.createSupplierScenarioService.execute.mock.callCount(), 0);
    });

    test('a confirmed scenario is saved for the authenticated Manager', async () => {
        const response = await asManager(request(app).post('/api/supplier-scenarios'))
            .send({ confirmed: true, scenario: validDocument() });

        assert.equal(response.status, 201);
        assert.equal(response.headers.location, `/api/supplier-scenarios/${SCENARIO_ID}`);
        assert.equal(response.body.confirmed, true);
        assert.equal(response.body.simulated, true);

        const [, context] = services.createSupplierScenarioService.execute.mock.calls[0].arguments;
        assert.deepEqual(context, { userId: managerId });
    });

    test('a scenario is revised with an expected version', async () => {
        const response = await asManager(request(app).put(`/api/supplier-scenarios/${SCENARIO_ID}`))
            .send({ confirmed: true, expectedVersion: 1, scenario: validDocument() });

        assert.equal(response.status, 200);
        assert.equal(
            services.reviseSupplierScenarioService.execute.mock.calls[0].arguments[1].expectedVersion,
            1
        );
    });

    test('lists, reads and deletes scenarios', async () => {
        assert.equal((await asManager(request(app).get('/api/supplier-scenarios'))).body.count, 1);
        assert.equal(
            (await asManager(request(app).get(`/api/supplier-scenarios/${SCENARIO_ID}`))).body.id,
            SCENARIO_ID
        );
        assert.equal(
            (await asManager(request(app).delete(`/api/supplier-scenarios/${SCENARIO_ID}`))).status,
            204
        );
        assert.equal(
            (await asManager(request(app).get('/api/supplier-scenarios/not%20valid'))).status,
            400
        );
    });

    test('Staff cannot import supplier scenarios', async () => {
        const response = await request(app)
            .post('/api/supplier-scenarios')
            .set('Cookie', sessionCookie(staffToken))
            .send({ confirmed: true, scenario: validDocument() });

        assert.equal(response.status, 403);
    });

    // ---------- AI06 endpoint for the planning service ----------

    test('the AI service reads the offers of a confirmed scenario', async () => {
        const response = await request(app)
            .get(`/api/planning/supplier-scenarios/${SCENARIO_ID}/offers`)
            .set('Authorization', 'Bearer supplier-test-service-token');

        assert.equal(response.status, 200);
        assert.deepEqual(
            services.getSupplierScenarioPlanningOffersService.execute.mock.calls[0].arguments,
            [SCENARIO_ID]
        );
    });

    test('the offers endpoint requires the service token', async () => {
        const response = await request(app)
            .get(`/api/planning/supplier-scenarios/${SCENARIO_ID}/offers`)
            .set('Cookie', sessionCookie(managerToken));

        assert.equal(response.status, 401);
    });

    test('the offers endpoint reports unknown scenarios with a machine-readable code', async () => {
        services.getSupplierScenarioPlanningOffersService.execute.mock.mockImplementation(async () => {
            const error = new NotFoundError('Confirmed supplier scenario not found');
            error.reason = 'SUPPLIER_SCENARIO_NOT_FOUND';
            throw error;
        });

        const response = await request(app)
            .get(`/api/planning/supplier-scenarios/${SCENARIO_ID}/offers`)
            .set('Authorization', 'Bearer supplier-test-service-token');

        assert.equal(response.status, 404);
        assert.equal(response.body.code, 'SUPPLIER_SCENARIO_NOT_FOUND');
    });

    test('the offers endpoint rejects malformed scenario identifiers', async () => {
        const response = await request(app)
            .get('/api/planning/supplier-scenarios/bad%20id/offers')
            .set('Authorization', 'Bearer supplier-test-service-token');

        assert.equal(response.status, 400);
        assert.equal(response.body.code, 'INVALID_INPUT');
    });
});
