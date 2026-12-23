const NotFoundError = require('../errors/NotFoundError');

// Executions keep their own copy of the forecast, so they remain
// available after the forecast is deleted.
class DeleteConsumptionForecastService {
    constructor(consumptionForecastRepository) {
        this.consumptionForecastRepository = consumptionForecastRepository;
    }

    async execute(id) {
        const deleted = await this.consumptionForecastRepository.deleteById(id);

        if (!deleted) {
            throw new NotFoundError('Previsão de consumo não encontrada.');
        }
    }
}

module.exports = DeleteConsumptionForecastService;
