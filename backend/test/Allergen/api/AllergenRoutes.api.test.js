const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createSecurity } = require('../../helpers/security');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ConflictError = require('../../../src/application/errors/ConflictError');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const UserModel = require('../../../src/infrastructure/database/models/UserModel');
const { ROLES } = require('../../../src/domain/user/Role');
const Allergen = require('../../../src/domain/allergen/Allergen');
const AllergenController = require(
    '../../../src/presentation/controllers/AllergenController'
);
const createAllergenRoutes = require(
    '../../../src/presentation/routes/allergen.routes'
);
const errorHandler = require('../../../src/presentation/middleware/error.middleware');

describe('BCK04 - Allergen API', () => {
    const baseUrl = '/api/allergens';
    const allergenCode = 'GLUTEN';

    let mongoServer;
    let originalJwtSecret;
    let managerToken;
    let otherRoleToken;
    let services;
    let app;

    const tokenFor = userId =>
        jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, { expiresIn: '1h', jwtid: crypto.randomUUID() });

    const makeError = (message, statusCode) =>
        new ({ 404: NotFoundError, 409: ConflictError }[statusCode])(message);

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'bck04-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const otherRole = Object.values(ROLES).find(role => role !== ROLES.MANAGER);

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test Manager',
            email: 'manager-bck04@example.com',
            passwordHash: 'test-hash',
            roles: [ROLES.MANAGER],
            active: true,
            activatedAt: new Date()
        });

        const other = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Test User',
            email: 'other-bck04@example.com',
            passwordHash: 'test-hash',
            roles: [otherRole],
            active: true,
            activatedAt: new Date()
        });

        managerToken = tokenFor(manager._id);
        otherRoleToken = tokenFor(other._id);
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
            createAllergenService: { execute: mock.fn() },
            getAllergenByIdService: { execute: mock.fn() },
            searchAllergensService: { execute: mock.fn() },
            updateAllergenService: { execute: mock.fn() },
            deleteAllergenService: { execute: mock.fn() }
        };

        app = express();
        app.use(express.json());
        app.use('/api', createAllergenRoutes(new AllergenController(services), createSecurity().routeGuards));
        app.use(errorHandler);
    });

    test('POST creates an allergen and returns 201', async () => {
        services.createAllergenService.execute.mock.mockImplementation(
            async () => new Allergen({ code: allergenCode, name: 'Glúten', euCode: 'gluten' })
        );

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: ' Glúten ' });

        assert.strictEqual(response.status, 201);
        assert.deepStrictEqual(response.body, { code: allergenCode, name: 'Glúten', euCode: 'gluten' });
        assert.strictEqual(response.headers.location, `${baseUrl}/${allergenCode}`);
        assert.deepStrictEqual(
            services.createAllergenService.execute.mock.calls[0].arguments,
            [{ name: 'Glúten' }]
        );
    });

    test('POST rejects a missing name with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({});

        assert.strictEqual(response.status, 400);
        assert.strictEqual(response.body.message, 'Invalid request data.');
        assert.ok(Array.isArray(response.body.details));
        assert.strictEqual(services.createAllergenService.execute.mock.callCount(), 0);
    });

    test('POST rejects a name that is too long with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'x'.repeat(Allergen.NAME_MAX_LENGTH + 1) });

        assert.strictEqual(response.status, 400);
        assert.strictEqual(services.createAllergenService.execute.mock.callCount(), 0);
    });

    test('POST rejects unknown fields with 400', async () => {
        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Glúten', colour: 'red' });

        assert.strictEqual(response.status, 400);
    });

    // ADR-0024: the optional code is the identity; it must be a business code.
    test('POST passes a given code and rejects an invalid one with 400', async () => {
        services.createAllergenService.execute.mock.mockImplementation(
            async () => new Allergen({ code: 'KIWI_FRUIT', name: 'Kiwi' })
        );

        const created = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Kiwi', code: 'KIWI_FRUIT' });

        assert.strictEqual(created.status, 201);
        assert.deepStrictEqual(services.createAllergenService.execute.mock.calls[0].arguments, [{ name: 'Kiwi', code: 'KIWI_FRUIT' }]);

        const invalid = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Kiwi', code: 'kiwi-fruit' });

        assert.strictEqual(invalid.status, 400);
    });

    test('POST returns 409 for a duplicated name', async () => {
        services.createAllergenService.execute.mock.mockImplementation(async () => {
            throw makeError('Já existe um alergénio com o nome \'Glúten\'.', 409);
        });

        const response = await request(app)
            .post(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Glúten' });

        assert.strictEqual(response.status, 409);
        assert.deepStrictEqual(
            response.body,
            { message: 'Já existe um alergénio com o nome \'Glúten\'.' }
        );
    });

    test('GET lists allergens with a name filter', async () => {
        services.searchAllergensService.execute.mock.mockImplementation(
            async () => [new Allergen({ code: allergenCode, name: 'Leite' })]
        );

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .query({ name: 'Lei' });

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, {
            count: 1,
            allergens: [{ code: allergenCode, name: 'Leite', euCode: 'milk' }]
        });
        assert.deepStrictEqual(
            services.searchAllergensService.execute.mock.calls[0].arguments,
            ['Lei']
        );
    });

    test('GET lists all allergens without a name filter', async () => {
        services.searchAllergensService.execute.mock.mockImplementation(async () => []);

        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, { count: 0, allergens: [] });
        assert.deepStrictEqual(
            services.searchAllergensService.execute.mock.calls[0].arguments,
            [undefined]
        );
    });

    test('GET rejects an empty name filter with 400', async () => {
        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .query({ name: '' });

        assert.strictEqual(response.status, 400);
    });

    test('GET by ID returns an allergen', async () => {
        services.getAllergenByIdService.execute.mock.mockImplementation(
            async () => new Allergen({ code: allergenCode, name: 'Ovos' })
        );

        const response = await request(app)
            .get(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, { code: allergenCode, name: 'Ovos', euCode: 'eggs' });
    });

    test('GET by ID returns 404 for a nonexistent allergen', async () => {
        services.getAllergenByIdService.execute.mock.mockImplementation(async () => {
            throw makeError('Alergénio não encontrado.', 404);
        });

        const response = await request(app)
            .get(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 404);
        assert.deepStrictEqual(response.body, { message: 'Alergénio não encontrado.' });
    });

    test('GET by ID rejects an invalid identifier with 400', async () => {
        const response = await request(app)
            .get(`${baseUrl}/abc`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 400);
        assert.strictEqual(services.getAllergenByIdService.execute.mock.callCount(), 0);
    });

    test('PATCH renames an allergen', async () => {
        services.updateAllergenService.execute.mock.mockImplementation(
            async () => new Allergen({ code: allergenCode, name: 'Leite e derivados' })
        );

        const response = await request(app)
            .patch(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Leite e derivados' });

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(response.body, { code: allergenCode, name: 'Leite e derivados', euCode: 'milk' });
        assert.deepStrictEqual(
            services.updateAllergenService.execute.mock.calls[0].arguments,
            [allergenCode, { name: 'Leite e derivados' }]
        );
    });

    test('PATCH rejects a missing name with 400', async () => {
        const response = await request(app)
            .patch(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({});

        assert.strictEqual(response.status, 400);
        assert.strictEqual(services.updateAllergenService.execute.mock.callCount(), 0);
    });

    test('PATCH returns 404 for a nonexistent allergen', async () => {
        services.updateAllergenService.execute.mock.mockImplementation(async () => {
            throw makeError('Alergénio não encontrado.', 404);
        });

        const response = await request(app)
            .patch(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Ovos' });

        assert.strictEqual(response.status, 404);
    });

    test('PATCH returns 409 for a duplicated name', async () => {
        services.updateAllergenService.execute.mock.mockImplementation(async () => {
            throw makeError('Duplicated', 409);
        });

        const response = await request(app)
            .patch(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .send({ name: 'Ovos' });

        assert.strictEqual(response.status, 409);
    });

    test('DELETE returns 204 for an unreferenced allergen', async () => {
        services.deleteAllergenService.execute.mock.mockImplementation(async () => {});

        const response = await request(app)
            .delete(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 204);
        assert.strictEqual(response.text, '');
    });

    test('DELETE returns 404 for a nonexistent allergen', async () => {
        services.deleteAllergenService.execute.mock.mockImplementation(async () => {
            throw makeError('Alergénio não encontrado.', 404);
        });

        const response = await request(app)
            .delete(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 404);
    });

    test('DELETE returns 409 for an allergen referenced by products', async () => {
        services.deleteAllergenService.execute.mock.mockImplementation(async () => {
            throw makeError(
                'O alergénio está associado a produtos e não pode ser removido.',
                409
            );
        });

        const response = await request(app)
            .delete(`${baseUrl}/${allergenCode}`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.strictEqual(response.status, 409);
        assert.deepStrictEqual(response.body, {
            message: 'O alergénio está associado a produtos e não pode ser removido.'
        });
    });

    test('returns 500 without internal details for unexpected errors', async () => {
        services.searchAllergensService.execute.mock.mockImplementation(async () => {
            throw new Error('database exploded');
        });

        const originalConsoleError = console.error;
        console.error = () => {};

        try {
            const response = await request(app)
                .get(baseUrl)
                .set('Cookie', `laprizza_session=${managerToken}`);

            assert.strictEqual(response.status, 500);
            assert.deepStrictEqual(
                response.body,
                { message: 'Ocorreu um erro interno no servidor.' }
            );
        } finally {
            console.error = originalConsoleError;
        }
    });

    test('returns 401 without authentication', async () => {
        for (const [method, url] of [
            ['post', baseUrl],
            ['get', baseUrl],
            ['get', `${baseUrl}/${allergenCode}`],
            ['patch', `${baseUrl}/${allergenCode}`],
            ['delete', `${baseUrl}/${allergenCode}`]
        ]) {
            const response = await request(app)[method](url).send({ name: 'Ovos' });

            assert.strictEqual(response.status, 401, `${method.toUpperCase()} ${url}`);
        }
    });

    test('returns 401 with an invalid token', async () => {
        const response = await request(app)
            .get(baseUrl)
            .set('Cookie', 'laprizza_session=invalid-token');

        assert.strictEqual(response.status, 401);
    });

    test('returns 403 for users without the Manager role', async () => {
        for (const [method, url] of [
            ['post', baseUrl],
            ['get', baseUrl],
            ['get', `${baseUrl}/${allergenCode}`],
            ['patch', `${baseUrl}/${allergenCode}`],
            ['delete', `${baseUrl}/${allergenCode}`]
        ]) {
            const response = await request(app)[method](url)
                .set('Cookie', `laprizza_session=${otherRoleToken}`)
                .send({ name: 'Ovos' });

            assert.strictEqual(response.status, 403, `${method.toUpperCase()} ${url}`);
        }

        assert.strictEqual(services.createAllergenService.execute.mock.callCount(), 0);
        assert.strictEqual(services.deleteAllergenService.execute.mock.callCount(), 0);
    });
});
