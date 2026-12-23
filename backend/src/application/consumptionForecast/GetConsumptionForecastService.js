const findConsumptionForecast = require('./findConsumptionForecast');

class GetConsumptionForecastService {
    constructor(consumptionForecastRepository) {
        this.consumptionForecastRepository = consumptionForecastRepository;
    }

    async execute(id) {
        return findConsumptionForecast(this.consumptionForecastRepository, id);
    }
}

module.exports = GetConsumptionForecastService;
