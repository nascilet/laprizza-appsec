const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const CalculateBomService = require(
    '../../../src/application/planning/CalculateBomService'
);

describe('AI05 - CalculateBomService', () => {
    test('sends the parameters with a calculation id and keeps the Backend calculation block', async () => {
        const sent = [];

        const planningService = {
            async calculateBom(request) {
                sent.push(request);
                return { calculation: { id: 'from-prolog' }, items: [] };
            }
        };

        const result = await new CalculateBomService(planningService)
            .execute({ scenarioId: 'bom-demo' });

        assert.equal(sent[0].scenarioId, 'bom-demo');
        assert.equal(sent[0].calculationId, result.calculation.id);
        assert.equal(result.calculation.type, 'BOM');
        assert.equal(result.calculation.scenarioId, 'bom-demo');
        assert.equal(result.calculation.orderIds, null);
        assert.deepEqual(result.items, []);
    });

    test('the calculation block identifies the data used (AI06)', async () => {
        const planningService = {
            async calculateBom() {
                return {
                    calculation: {
                        snapshotId: 'execution-1-abc',
                        source: 'SIMULATED',
                        dataVersion: 'abc',
                        retrievedAt: '2026-11-20T10:00:00Z',
                        simulation: true
                    },
                    items: []
                };
            }
        };

        const { calculation } = await new CalculateBomService(planningService)
            .execute({ scenarioId: 'bom-demo' });

        assert.equal(calculation.snapshotId, 'execution-1-abc');
        assert.equal(calculation.source, 'SIMULATED');
        assert.equal(calculation.dataVersion, 'abc');
        assert.equal(calculation.retrievedAt, '2026-11-20T10:00:00Z');
        assert.equal(calculation.simulation, true);
    });

    test('without identification from the planning service, the data is unknown and treated as a simulation', async () => {
        const planningService = { async calculateBom() { return { items: [] }; } };

        const { calculation } = await new CalculateBomService(planningService)
            .execute({ scenarioId: 'bom-demo' });

        assert.equal(calculation.source, null);
        assert.equal(calculation.dataVersion, null);
        assert.equal(calculation.retrievedAt, null);
        assert.equal(calculation.simulation, true);
    });
});