const { describe, test, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const {
    buildContainer,
    registrationName
} = require('../../src/main/container');

const createApp = require('../../src/main/app');

const MongoProductRepository = require(
    '../../src/infrastructure/database/repositories/MongoProductRepository'
);
const LocalSharedResourceFileRepository = require(
    '../../src/infrastructure/filesystem/repositories/LocalSharedResourceFileRepository'
);
const ProductController = require(
    '../../src/presentation/controllers/ProductController'
);

// The email adapters validate their SMTP and link configuration when constructed.
function configureTestEnvironment() {
    Object.assign(process.env, {
        SMTP_HOST: process.env.SMTP_HOST || 'localhost',
        SMTP_PORT: process.env.SMTP_PORT || '1025',
        SMTP_USER: process.env.SMTP_USER || 'test-user',
        SMTP_PASS: process.env.SMTP_PASS || 'test-password',
        EMAIL_FROM: process.env.EMAIL_FROM || 'LaPrizza <test@example.com>',
        FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:4200',
        JWT_SECRET: process.env.JWT_SECRET || 'composition-root-test-secret'
    });
}

describe('ADR-0023 - Composition root', () => {
    let container;

    before(() => {
        configureTestEnvironment();
        container = buildContainer();
    });

    describe('naming convention', () => {
        test('removes technology prefixes from adapters so they match port names', () => {
            const adapter = { adapter: true };

            assert.equal(registrationName('MongoProductRepository', adapter), 'productRepository');
            assert.equal(registrationName('LocalSharedResourceFileRepository', adapter), 'sharedResourceFileRepository');
            assert.equal(registrationName('BcryptPasswordHasher', adapter), 'passwordHasher');
            assert.equal(registrationName('GoogleExternalIdentityProvider', adapter), 'externalIdentityProvider');
        });

        test('keeps the full camelCase name of other classes', () => {
            assert.equal(registrationName('CreateProductService'), 'createProductService');
            assert.equal(registrationName('GoogleAuthController'), 'googleAuthController');
            assert.equal(registrationName('Mongolia', { adapter: true }), 'mongolia');
        });
    });

    describe('container', () => {
        test('resolves every registered dependency', () => {
            const failures = [];

            for (const name of Object.keys(container.registrations)) {
                try {
                    container.resolve(name);
                } catch (error) {
                    failures.push(`${name}: ${error.message.split('\n')[0]}`);
                }
            }

            assert.deepEqual(failures, []);
        });

        test('binds application ports to their infrastructure implementations', () => {
            assert.ok(container.resolve('productRepository') instanceof MongoProductRepository);
            assert.ok(
                container.resolve('sharedResourceFileRepository') instanceof
                LocalSharedResourceFileRepository
            );
        });

        test('registers only infrastructure adapters as repositories', () => {
            const repositories = Object.keys(container.registrations)
                .filter(name => name.endsWith('Repository'));

            assert.ok(repositories.length > 0);

            for (const name of repositories) {
                assert.match(
                    container.resolve(name).constructor.name,
                    /^(Mongo|Local|Json)[A-Z]/,
                    `${name} must resolve to an infrastructure adapter, not a port definition`
                );
            }
        });

        test('injects positional and destructured constructor dependencies', () => {
            const controller = container.resolve('productController');
            const createProductService = container.resolve('createProductService');

            assert.ok(controller instanceof ProductController);
            assert.equal(controller.createProductService, createProductService);
            assert.equal(
                createProductService.productRepository,
                container.resolve('productRepository')
            );
        });

        test('binds the technical ports to their adapters', () => {
            const expected = {
                transactionManager: 'MongoTransactionManager',
                idGenerator: 'UuidIdGenerator',
                passwordHasher: 'BcryptPasswordHasher',
                externalIdentityProvider: 'GoogleExternalIdentityProvider',
                // The port is named like a service; it must not shadow its adapter.
                planningService: 'HttpPlanningService'
            };

            for (const [port, adapter] of Object.entries(expected)) {
                assert.equal(container.resolve(port).constructor.name, adapter);
            }
        });

        test('shares singleton instances', () => {
            assert.equal(
                container.resolve('productRepository'),
                container.resolve('productRepository')
            );
        });

        test('keeps constructor defaults for unregistered optional dependencies', () => {
            const service = container.resolve('createProductService');

            assert.equal(typeof service.generateId, 'function');
        });
    });

    describe('application', () => {
        let app;

        before(() => {
            app = createApp(container);
        });

        test('exposes the public health check', async () => {
            const response = await request(app).get('/api/health');

            assert.equal(response.status, 200);
            assert.equal(response.body.status, 'OK');
        });

        test('mounts protected routes behind authentication', async () => {
            const response = await request(app).get('/api/products');

            assert.equal(response.status, 401);
        });

        test('mounts the AI planning routes behind the service identity', async () => {
            const previous = process.env.BACKEND_SERVICE_TOKEN;
            process.env.BACKEND_SERVICE_TOKEN = 'composition-test-token';

            try {
                const response = await request(app)
                    .get('/api/planning/forecasts?forecastId=x');

                assert.equal(response.status, 401);
            } finally {
                if (previous === undefined) {
                    delete process.env.BACKEND_SERVICE_TOKEN;
                } else {
                    process.env.BACKEND_SERVICE_TOKEN = previous;
                }
            }
        });

        test('serves the API documentation', async () => {
            const response = await request(app).get('/api-docs/');

            assert.equal(response.status, 200);
        });
    });
});
