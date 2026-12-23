// Returns null when the scenario does not exist.
class PlanningScenarioRepository {
    async findByForecastId(forecastId) {
        throw new Error('Not implemented.');
    }

    // AI01: demonstration scenarios for the BOM, as { id, name, description, orderIds }.
    async listBomScenarios() {
        throw new Error('Not implemented.');
    }
}

module.exports = PlanningScenarioRepository;
