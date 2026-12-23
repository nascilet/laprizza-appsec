const { describe, test, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const express = require('express');
const request = require('supertest');

const NotFoundError = require('../../../src/application/errors/NotFoundError');
const CatalogueController = require(
    '../../../src/presentation/controllers/CatalogueController'
);
const createCatalogueRoutes = require(
    '../../../src/presentation/routes/catalogue.routes'
);
const errorHandler = require('../../../src/presentation/middleware/error.middleware');

describe('BCK11 - Catalogue API', () => {
    const productId = '3f2b8c1e-9a4d-4f6b-8c2a-1d5e7f9a0b3c';
    const baseUrl = '/api/catalogue/products';

    let services;
    let app;

    beforeEach(() => {
        services = {
            listCatalogueProductsService: { execute: mock.fn(async () => []) },
            getCatalogueProductService: { execute: mock.fn() }
        };

        app = express();
        app.use(express.json());
        app.use('/api', createCatalogueRoutes(new CatalogueController(services)));
        app.use(errorHandler);
    });

    test('GET lists the catalogue without authentication', async () => {
        services.listCatalogueProductsService.execute.mock.mockImplementation(
            async () => [{ id: productId, name: 'Cola' }]
        );

        const response = await request(app).get(baseUrl);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.count, 1);
        assert.strictEqual(response.body.products[0].name, 'Cola');
    });

    test('GET passes the search filters to the service', async () => {
        await request(app)
            .get(baseUrl)
            .query({ name: 'Cola', categoryCode: 'beverages', limit: '10', skip: '5' });

        assert.deepStrictEqual(
            services.listCatalogueProductsService.execute.mock.calls[0].arguments,
            [{ name: 'Cola', categoryCode: 'beverages', limit: '10', skip: '5' }]
        );
    });

    test('GET rejects an invalid limit with 400', async () => {
        const response = await request(app).get(baseUrl).query({ limit: '0' });

        assert.strictEqual(response.status, 400);
        assert.strictEqual(
            services.listCatalogueProductsService.execute.mock.callCount(),
            0
        );
    });

    test('GET rejects unknown filters with 400', async () => {
        const response = await request(app).get(baseUrl).query({ active: 'false' });

        assert.strictEqual(response.status, 400);
    });

    test('GET by ID returns the catalogue product', async () => {
        services.getCatalogueProductService.execute.mock.mockImplementation(
            async () => ({ id: productId, name: 'Margherita', isPredefinedPizza: true })
        );

        const response = await request(app).get(`${baseUrl}/${productId}`);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(response.body.name, 'Margherita');
    });

    test('GET by ID returns 404 for a product not offered for sale', async () => {
        services.getCatalogueProductService.execute.mock.mockImplementation(async () => {
            throw new NotFoundError('Product is not available in the catalogue.');
        });

        const response = await request(app).get(`${baseUrl}/${productId}`);

        assert.strictEqual(response.status, 404);
    });

    test('GET by ID rejects an invalid identifier with 400', async () => {
        const response = await request(app).get(`${baseUrl}/not-a-uuid`);

        assert.strictEqual(response.status, 400);
    });
});