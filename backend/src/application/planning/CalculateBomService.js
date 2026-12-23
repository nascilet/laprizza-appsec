const crypto = require('node:crypto');

class CalculateBomService {
    constructor(planningService) {
        this.planningService = planningService;
    }

    async execute({ scenarioId, orderIds }) {
        const calculationId = crypto.randomUUID();

        const result = await this.planningService.calculateBom({
            calculationId,
            scenarioId,
            orderIds
        });

        return {
            ...result,
            calculation: {
                id: calculationId,
                type: 'BOM',
                executedAt: new Date().toISOString(),
                scenarioId: result.calculation?.scenarioId ?? scenarioId ?? null,
                snapshotId: result.calculation?.snapshotId ?? null,
                source: result.calculation?.source ?? null,
                dataVersion: result.calculation?.dataVersion ?? null,
                retrievedAt: result.calculation?.retrievedAt ?? null,
                simulation: result.calculation?.simulation ?? true,
                orderIds: orderIds ?? null
            }
        };
    }
}

module.exports = CalculateBomService;