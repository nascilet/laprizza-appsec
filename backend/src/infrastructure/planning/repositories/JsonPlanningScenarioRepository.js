const PlanningScenarioRepository = require('../../../application/interfaces/PlanningScenarioRepository');

const demoScenario = require('./demo-scenario.json');
const { scenarios: bomScenarios } = require('./bom-scenarios.json');
const forecastPizzeria = require('./forecast-pizzeria.json');

// AI02 demonstration: four days of forecast on the recipes and stock of
// bom-pizzeria, with at least three suppliers for each product type.
const FORECAST_PIZZERIA_ID = 'forecast-pizzeria';

// AI01 demonstration scenarios built on the AI02 demo scenario.
const DEMO_BOM_SCENARIOS = Object.freeze([
    {
        id: 'bom-demo',
        name: 'Ten medium margheritas, insufficient stock (simulated)',
        description: 'Four dough units in stock: the remaining six are expanded into flour; flour and cheese need replenishment.'
    },
    {
        id: 'bom-sufficient',
        name: 'Ten medium margheritas, sufficient stock (simulated)',
        description: 'Same order with enough flour and cheese in stock: nothing needs replenishment.'
    }
]);

function orderIds(scenario) {
    return [...new Set(scenario.forecasts.map(row => row.orderId).filter(Boolean))];
}

function withoutMetadata({ id, name, description, ...scenario }) {
    return scenario;
}

// Returns a copy, so callers cannot change the source scenarios. Every
// scenario is simulated and always the same (reproducible).
class JsonPlanningScenarioRepository extends PlanningScenarioRepository {
    async findByForecastId(forecastId) {
        if (forecastId === FORECAST_PIZZERIA_ID) {
            const pizzeria = bomScenarios.find(scenario => scenario.id === 'bom-pizzeria');
            return structuredClone({
                ...withoutMetadata(pizzeria),
                ...forecastPizzeria,
                forecastId
            });
        }

        const bomScenario = bomScenarios.find(scenario => scenario.id === forecastId);
        if (bomScenario) {
            return structuredClone(withoutMetadata(bomScenario));
        }

        if (![demoScenario.forecastId, 'bom-demo', 'bom-sufficient'].includes(forecastId)) {
            return null;
        }

        const scenario = structuredClone(demoScenario);
        if (forecastId === 'bom-sufficient') {
            scenario.stock.push(
                { itemId: 'flour', quantity: 1000 },
                { itemId: 'cheese', quantity: 1000 }
            );
        }

        return scenario;
    }

    async listBomScenarios() {
        return [
            ...DEMO_BOM_SCENARIOS.map(scenario => ({ ...scenario, orderIds: orderIds(demoScenario) })),
            ...bomScenarios.map(({ id, name, description, ...scenario }) => ({
                id, name, description, orderIds: orderIds(scenario)
            }))
        ];
    }
}

module.exports = JsonPlanningScenarioRepository;
