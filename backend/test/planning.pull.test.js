
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

const createPlanningRoutes = require(
  '../src/presentation/routes/planning.routes'
);
const PlanningDatasetController = require(
  '../src/presentation/controllers/PlanningDatasetController'
);
const GetPlanningDatasetService = require(
  '../src/application/planning/GetPlanningDatasetService'
);
const JsonPlanningScenarioRepository = require(
  '../src/infrastructure/planning/repositories/JsonPlanningScenarioRepository'
);
const EnvironmentApplicationSettings = require(
  '../src/infrastructure/config/EnvironmentApplicationSettings'
);

const app = express();
app.use(
  '/api/planning',
  createPlanningRoutes(
    new PlanningDatasetController({
      getPlanningDatasetService: new GetPlanningDatasetService(
        new JsonPlanningScenarioRepository(),
        new EnvironmentApplicationSettings()
      )
    })
  )
);

process.env.BACKEND_SERVICE_TOKEN = 'test-only-token';
process.env.PLANNING_DEMO_ENABLED = 'true';

test('six datasets share the same snapshot ID', async () => {
  const names = [
    'forecasts',
    'bom',
    'stock',
    'deliveries',
    'offers',
    'item-units'
  ];

  const responses = await Promise.all(
    names.map(name =>
      request(app)
        .get(
          `/api/planning/${name}?forecastId=forecast-001`
        )
        .set('Authorization', 'Bearer test-only-token')
    )
  );

  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.equal(response.body.source, 'SIMULATED');
    assert.ok(Array.isArray(response.body.data));
  }

  assert.equal(
    new Set(
      responses.map(r => r.body.snapshotId)
    ).size,
    1
  );
});

test('unauthorized requests are rejected', async () => {
  const response = await request(app)
    .get(
      '/api/planning/stock?forecastId=forecast-001'
    );

  assert.equal(response.status, 401);
});

test('unknown scenario is not silently substituted', async () => {
  const response = await request(app)
    .get('/api/planning/stock?forecastId=unknown')
    .set('Authorization', 'Bearer test-only-token');

  assert.equal(response.status, 404);
});

test('missing forecastId is rejected', async () => {
  const response = await request(app)
    .get('/api/planning/stock')
    .set('Authorization', 'Bearer test-only-token');

  assert.equal(response.status, 400);
});

test('the pizzeria forecast has at least three suppliers for every purchased item', async () => {
  const dataset = async name => (
    await request(app)
      .get(`/api/planning/${name}?forecastId=forecast-pizzeria`)
      .set('Authorization', 'Bearer test-only-token')
  ).body.data;

  const [bom, offers, forecasts] = await Promise.all(
    ['bom', 'offers', 'forecasts'].map(dataset)
  );
  // Water for the doughs comes from the mains: it is in stock but never bought.
  const purchased = bom.filter(item => item.type !== 'assembly' && item.itemId !== 'water');

  for (const { itemId } of purchased) {
    const suppliers = new Set(
      offers.filter(offer => offer.itemId === itemId).map(offer => offer.supplierId)
    );
    assert.ok(suppliers.size >= 3, `${itemId} has ${suppliers.size} supplier(s)`);
  }

  assert.ok(new Set(forecasts.map(row => row.date)).size >= 2);
});
