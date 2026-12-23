const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const crypto = require('node:crypto');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../../src/domain/user/Role');
const PlanningController = require('../../../src/presentation/controllers/PlanningController');
const createPlanningCalculationRoutes = require('../../../src/presentation/routes/planningCalculation.routes');
const errorHandler = require('../../../src/presentation/middleware/error.middleware');
const PlanningError = require('../../../src/application/errors/PlanningError');

const validRequest = { forecastId: 'forecast-001' };
const PREFIX = '/api/planning/calculations';

describe('AI05 - Planning API', () => {
    let mongoServer;
    let originalJwtSecret;
    const tokens = {};
    let services;
    let app;

    const tokenFor = userId =>
        jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, {
            expiresIn: '1h',
            jwtid: crypto.randomUUID()
        });

    const post = (path, role) => {
        const call = request(app).post(path);
        return role ? call.set('Cookie', `laprizza_session=${tokens[role]}`) : call;
    };

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'ai05-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        for (const role of Object.values(ROLES)) {
            const user = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
                name: `Test ${role}`,
                email: `${role.toLowerCase()}-ai05@example.com`,
                passwordHash: 'test-hash',
                roles: [role],
                active: true,
                activatedAt: new Date()
            });

            tokens[role] = tokenFor(user._id);
        }
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }

        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalJwtSecret;
        }
    });

    beforeEach(() => {
        services = {
            calculateBomService: { execute: mock.fn(async () => ({ items: [] })) },
            calculateRequirementsService: { execute: mock.fn(async () => ({ purchaseProposals: [] })) }
        };

        app = express();
        app.use(express.json());
        app.use(PREFIX, createPlanningCalculationRoutes(new PlanningController(services), createSecurity().routeGuards));
        app.use(errorHandler);
    });

    test('Manager runs a requirements calculation (200)', async () => {
        const response = await post(`${PREFIX}/requirements`, ROLES.MANAGER)
            .send({ ...validRequest, referenceDate: '2026-11-20' });

        assert.equal(response.status, 200);
        assert.deepEqual(response.body, { purchaseProposals: [] });
        assert.deepEqual(
            services.calculateRequirementsService.execute.mock.calls[0].arguments,
            [{ ...validRequest, referenceDate: '2026-11-20' }]
        );
    });

    test('Manager runs a BOM calculation (200)', async () => {
        const response = await post(`${PREFIX}/bom`, ROLES.MANAGER)
            .send({ scenarioId: 'bom-demo' });

        assert.equal(response.status, 200);
        assert.deepEqual(response.body, { items: [] });
    });

    test('missing required fields is 400 and the service is not called', async () => {
        const response = await post(`${PREFIX}/requirements`, ROLES.MANAGER).send({});

        assert.equal(response.status, 400);
        assert.equal(response.body.details.length, 1);
        assert.equal(services.calculateRequirementsService.execute.mock.callCount(), 0);
    });

    test('impossible reference date is 400', async () => {
        const response = await post(`${PREFIX}/requirements`, ROLES.MANAGER)
            .send({ ...validRequest, referenceDate: '2026-02-30' });

        assert.equal(response.status, 400);
    });

    test('orderIds must be a list (400)', async () => {
        const response = await post(`${PREFIX}/bom`, ROLES.MANAGER)
            .send({ orderIds: 'o-1' });

        assert.equal(response.status, 400);
    });

    const { KINDS } = PlanningError;

    const planningErrors = [
        [KINDS.NOT_FOUND, 404, 'FORECAST_NOT_FOUND', undefined],
        [KINDS.MISSING_INFORMATION, 422, 'MISSING_INFORMATION', [{ code: 'MISSING_BOM', message: 'Sem BOM.' }]],
        [KINDS.UNAVAILABLE, 503, 'BACKEND_UNAVAILABLE', undefined],
        [KINDS.UNAVAILABLE, 503, 'PLANNING_UNAVAILABLE', undefined]
    ];

    for (const [kind, status, code, problems] of planningErrors) {
        test(`${code} is answered with ${status} and its code`, async () => {
            services.calculateRequirementsService.execute.mock.mockImplementation(async () => {
                throw new PlanningError(kind, code, 'Mensagem.', problems);
            });

            const response = await post(`${PREFIX}/requirements`, ROLES.MANAGER).send(validRequest);

            assert.equal(response.status, status);
            assert.equal(response.body.code, code);
            assert.deepEqual(response.body.problems, problems);
        });
    }

    test('without a session is 401', async () => {
        const response = await post(`${PREFIX}/requirements`).send(validRequest);

        assert.equal(response.status, 401);
        assert.equal(services.calculateRequirementsService.execute.mock.callCount(), 0);
    });

    for (const role of Object.values(ROLES).filter(role => role !== ROLES.MANAGER)) {
        test(`${role} is refused with 403`, async () => {
            const response = await post(`${PREFIX}/requirements`, role).send(validRequest);

            assert.equal(response.status, 403);
            assert.equal(services.calculateRequirementsService.execute.mock.callCount(), 0);
        });
    }
});
