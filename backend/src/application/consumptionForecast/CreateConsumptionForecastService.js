const ConsumptionForecast = require('../../domain/consumptionForecast/ConsumptionForecast');

class CreateConsumptionForecastService {
    constructor(consumptionForecastRepository, forecastEntryReferenceValidator, idGenerator) {
        this.consumptionForecastRepository = consumptionForecastRepository;
        this.forecastEntryReferenceValidator = forecastEntryReferenceValidator;
        this.idGenerator = idGenerator;
    }

    async execute({ name, startDate, endDate, entries }) {
        const forecast = new ConsumptionForecast({
            id: this.idGenerator.nextId(),
            name,
            startDate,
            endDate,
            entries
        });

        await this.forecastEntryReferenceValidator.validate(forecast.entries);

        return this.consumptionForecastRepository.create(forecast);
    }
}

module.exports = CreateConsumptionForecastService;
