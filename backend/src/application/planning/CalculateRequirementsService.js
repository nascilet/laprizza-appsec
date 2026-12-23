const crypto = require('node:crypto');

class CalculateRequirementsService {
    constructor(planningService) {
        this.planningService = planningService;
    }

    async execute({ forecastId, referenceDate }) {
        const date = referenceDate ?? new Date().toISOString().slice(0, 10);

        const result = await this.planningService.calculateRequirements({
            forecastId,
            referenceDate: date
        });

        return {
            ...result,
            calculation: {
                id: crypto.randomUUID(),
                type: 'REQUIREMENTS',
                executedAt: new Date().toISOString(),
                forecastId,
                referenceDate: date,
                // AI06: which data was used, and whether any of it is simulated.
                snapshotId: result.snapshotId ?? null,
                source: result.source ?? null,
                dataVersion: result.dataVersion ?? null,
                retrievedAt: result.retrievedAt ?? null,
                simulation: result.simulation ?? true
            }
        };
    }
}

module.exports = CalculateRequirementsService;