const NotFoundError = require('../errors/NotFoundError');

async function findConsumptionForecast(consumptionForecastRepository, id) {
    const forecast = await consumptionForecastRepository.findById(id);

    if (!forecast) {
        throw new NotFoundError('Previsão de consumo não encontrada.');
    }

    return forecast;
}

module.exports = findConsumptionForecast;
