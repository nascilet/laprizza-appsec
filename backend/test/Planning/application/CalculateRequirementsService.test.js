const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const CalculateRequirementsService = require(
    '../../../src/application/planning/CalculateRequirementsService'
);
const PlanningError = require('../../../src/application/errors/PlanningError');

function makeService(answer = async () => ({ purchaseProposals: [] })) {
    const sent = [];

    const planningService = {
        async calculateRequirements(request) {
            sent.push(request);
            return answer();
        }
    };

    return { service: new CalculateRequirementsService(planningService), sent };
}

describe('AI05 - CalculateRequirementsService', () => {
    test('sends only the parameters and adds the calculation block', async () => {
        const { service, sent } = makeService();

        const result = await service.execute({ forecastId: 'forecast-001', referenceDate: '2026-11-20' });

        assert.deepEqual(sent, [{ forecastId: 'forecast-001', referenceDate: '2026-11-20' }]);
        assert.deepEqual(result.purchaseProposals, []);
        assert.equal(result.calculation.type, 'REQUIREMENTS');
        assert.equal(result.calculation.forecastId, 'forecast-001');
        assert.equal(result.calculation.referenceDate, '2026-11-20');
        assert.ok(result.calculation.id);
    });

    test('the calculation block identifies the data used', async () => {
        const { service } = makeService(async () => ({
            snapshotId: 'demo-1', source: 'ACTUAL', simulation: false,
            dataVersion: 'abc', retrievedAt: '2026-11-20T10:00:00Z'
        }));

        const { calculation } = await service.execute({ forecastId: 'forecast-001' });

        assert.equal(calculation.snapshotId, 'demo-1');
        assert.equal(calculation.source, 'ACTUAL');
        assert.equal(calculation.simulation, false);
        assert.equal(calculation.dataVersion, 'abc');
        assert.equal(calculation.retrievedAt, '2026-11-20T10:00:00Z');
    });

    test('defaults the reference date to today', async () => {
        const { service, sent } = makeService();

        await service.execute({ forecastId: 'forecast-001' });

        assert.equal(sent[0].referenceDate, new Date().toISOString().slice(0, 10));
    });

    test('planning errors are passed on unchanged', async () => {
        const error = new PlanningError(PlanningError.KINDS.NOT_FOUND, 'FORECAST_NOT_FOUND', 'Previsao nao encontrada.');
        const { service } = makeService(async () => { throw error; });

        await assert.rejects(service.execute({ forecastId: 'x' }), error);
    });
});