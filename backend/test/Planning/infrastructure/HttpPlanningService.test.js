const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const HttpPlanningService = require(
    '../../../src/infrastructure/planning/HttpPlanningService'
);
const PlanningError = require('../../../src/application/errors/PlanningError');
const { runWithContext } = require('../../../src/application/correlation/requestContext');

describe('AI05 - HttpPlanningService', () => {
    let server;
    let baseUrl;
    let reply;

    before(async () => {
        server = http.createServer((req, res) => {
            let body = '';
            req.on('data', chunk => { body += chunk; });
            req.on('end', () => {
                reply(req, JSON.parse(body), res);
            });
        });

        await new Promise(resolve => server.listen(0, resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(() => {
        server.closeAllConnections();
        server.close();
    });

    function answer(status, body) {
        reply = (req, request, res) => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(body));
        };
    }

    // The planning service status maps to an HTTP-independent kind.
    const KIND_BY_STATUS = {
        404: PlanningError.KINDS.NOT_FOUND,
        422: PlanningError.KINDS.MISSING_INFORMATION,
        503: PlanningError.KINDS.UNAVAILABLE
    };

    function expectPlanningError(statusCode, code) {
        return error => {
            assert.ok(error instanceof PlanningError);
            assert.equal(error.kind, KIND_BY_STATUS[statusCode]);
            assert.equal(error.code, code);
            return true;
        };
    }

    test('posts the parameters to /planning and returns the result', async () => {
        let received;

        reply = (req, request, res) => {
            received = { path: req.url, request };
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ purchaseProposals: [] }));
        };

        const service = new HttpPlanningService(baseUrl);
        const result = await service.calculateRequirements({ forecastId: 'forecast-001', referenceDate: '2026-11-20' });

        assert.deepEqual(result, { purchaseProposals: [] });
        assert.equal(received.path, '/planning');
        assert.deepEqual(received.request, { forecastId: 'forecast-001', referenceDate: '2026-11-20' });
    });

    // AA09 (ADR-0037): the AI service receives the request's correlation id.
    test('sends the correlation id of the current request, and none outside a request', async () => {
        const seen = [];

        reply = (req, request, res) => {
            seen.push(req.headers['x-correlation-id'] ?? null);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ purchaseProposals: [] }));
        };

        const service = new HttpPlanningService(baseUrl);
        await runWithContext({ correlationId: 'aa09-http-0001' }, () => service.calculateRequirements({ forecastId: 'f1' }));
        await service.calculateRequirements({ forecastId: 'f1' });

        assert.deepEqual(seen, ['aa09-http-0001', null]);
    });

    test('404 is passed on with its code', async () => {
        answer(404, { code: 'FORECAST_NOT_FOUND', message: 'Previsao nao encontrada no Backend.' });

        const service = new HttpPlanningService(baseUrl);

        await assert.rejects(service.calculateRequirements({}), expectPlanningError(404, 'FORECAST_NOT_FOUND'));
    });

    test('422 is passed on with its code and problems', async () => {
        const problems = [{ code: 'MISSING_BOM', message: 'Sem BOM.' }];
        answer(422, { code: 'MISSING_INFORMATION', message: 'Faltam dados.', problems });

        const service = new HttpPlanningService(baseUrl);

        await assert.rejects(service.calculateBom({}), error => {
            expectPlanningError(422, 'MISSING_INFORMATION')(error);
            assert.deepEqual(error.problems, problems);
            return true;
        });
    });

    test('503 from Prolog (planning data unavailable) is passed on with its code', async () => {
        answer(503, { code: 'BACKEND_UNAVAILABLE', message: 'Backend indisponivel.' });

        const service = new HttpPlanningService(baseUrl);

        await assert.rejects(service.calculateRequirements({}), expectPlanningError(503, 'BACKEND_UNAVAILABLE'));
    });

    test('400 from the planning service preserves the code and details', async () => {
        answer(400, { code: 'INVALID_INPUT', message: 'Dados invalidos.', details: ['orderIds'] });

        const service = new HttpPlanningService(baseUrl);

        await assert.rejects(service.calculateBom({}), error => {
            assert.ok(error instanceof PlanningError);
            assert.equal(error.kind, PlanningError.KINDS.INVALID_INPUT);
            assert.equal(error.code, 'INVALID_INPUT');
            assert.deepEqual(error.problems, ['orderIds']);
            return true;
        });
    });

    test('timeout is PLANNING_UNAVAILABLE', async () => {
        reply = () => {};

        const service = new HttpPlanningService(baseUrl, 100);

        await assert.rejects(service.calculateBom({}), expectPlanningError(503, 'PLANNING_UNAVAILABLE'));
    });

    test('connection refused is PLANNING_UNAVAILABLE', async () => {
        const service = new HttpPlanningService('http://127.0.0.1:1');

        await assert.rejects(service.calculateBom({}), expectPlanningError(503, 'PLANNING_UNAVAILABLE'));
    });
});
