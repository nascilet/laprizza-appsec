'use strict';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const HttpPlanningService = require('../../../src/infrastructure/planning/HttpPlanningService');
const PlanningError = require('../../../src/application/errors/PlanningError');
const { result: EXAMPLE } = require('../../../../docs/contracts/preparation-planning-v1.example.json');
const REVISED = require('../../../../docs/user-stories/AI/AI08/verification/scenario-new-order-oven-fault.json');

describe('AI07 - HttpPlanningService.schedule', () => {
    let server;
    let baseUrl;
    let reply;
    let received;

    before(async () => {
        server = http.createServer((req, res) => {
            let body = '';
            req.on('data', chunk => { body += chunk; });
            req.on('end', () => {
                received = { path: req.url, body: JSON.parse(body), authorization: req.headers.authorization };
                reply(res);
            });
        });

        await new Promise(resolve => server.listen(0, resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(() => {
        server.closeAllConnections();
        server.close();
    });

    const answer = (status, body) => {
        reply = res => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(body));
        };
    };

    const request = { contractVersion: 'laprizza.preparation-planning/v1', snapshotId: EXAMPLE.snapshotId, algorithm: { id: 'BASELINE' } };

    test('posts to /schedule and returns a result that satisfies the contract', async () => {
        answer(200, EXAMPLE);

        const result = await new HttpPlanningService(baseUrl).schedule(request);

        assert.equal(received.path, '/schedule');
        assert.deepEqual(received.body, request);
        assert.deepEqual(result, EXAMPLE);
    });

    test('a result that breaks the contract is rejected (PLANNING_CONTRACT_VIOLATION)', async () => {
        const broken = structuredClone(EXAMPLE);
        broken.activities[0].durationS = -5;
        answer(200, broken);

        await assert.rejects(new HttpPlanningService(baseUrl).schedule(request), error => {
            assert.ok(error instanceof PlanningError);
            assert.equal(error.kind, PlanningError.KINDS.CONTRACT_VIOLATION);
            assert.equal(error.code, 'PLANNING_CONTRACT_VIOLATION');
            assert.ok(error.problems.length > 0);
            return true;
        });
    });

    test('a planning error keeps its specific code', async () => {
        answer(422, { code: 'SEARCH_BUDGET_EXCEEDED', message: 'Orçamento excedido.', problems: [] });

        await assert.rejects(new HttpPlanningService(baseUrl).schedule(request), error =>
            error.kind === PlanningError.KINDS.MISSING_INFORMATION && error.code === 'SEARCH_BUDGET_EXCEEDED');
    });

    test('the timeout covers the computation budget', async () => {
        reply = res => setTimeout(() => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(EXAMPLE));
        }, 300);

        const service = new HttpPlanningService(baseUrl, 100);
        const result = await service.schedule({ ...request, computationBudget: { maxMillis: 1000 } });

        assert.equal(result.snapshotId, EXAMPLE.snapshotId);
    });

    // AI08
    test('a valid previous result is sent and the revised result satisfies the contract', async () => {
        answer(200, REVISED.result);
        received = null;

        const result = await new HttpPlanningService(baseUrl).schedule({ ...request, baseline: EXAMPLE });

        assert.deepEqual(received.body.baseline, EXAMPLE);
        assert.equal(result.revision.difference.verdict, 'WORSE');
    });

    test('an invalid previous result is rejected without calling the planning service', async () => {
        received = null;
        const broken = structuredClone(EXAMPLE);
        delete broken.activities;

        await assert.rejects(new HttpPlanningService(baseUrl).schedule({ ...request, baseline: broken }), error => {
            assert.equal(error.kind, PlanningError.KINDS.INVALID_INPUT);
            assert.equal(error.code, 'INVALID_BASELINE');
            assert.ok(error.problems.every(problem => problem.path.startsWith('/baseline')));
            return true;
        });
        assert.equal(received, null);
    });

    // AA08: service identity of the back end in the planning service.
    test('the back end authenticates itself with its own service token', async () => {
        answer(200, EXAMPLE);

        await new HttpPlanningService(baseUrl, 1000, 'planning-token').schedule(request);

        assert.equal(received.authorization, 'Bearer planning-token');
    });

    test('a rejected or unconfigured service identity is reported as unavailable', async () => {
        for (const [status, code] of [[401, 'UNAUTHORIZED'], [503, 'SERVICE_TOKEN_NOT_CONFIGURED']]) {
            answer(status, { code, message: 'x' });

            await assert.rejects(new HttpPlanningService(baseUrl, 1000, 'wrong').schedule(request), error =>
                error.kind === PlanningError.KINDS.UNAVAILABLE && error.code === 'PLANNING_SERVICE_UNAUTHORIZED');
        }
    });
});
