const ConflictError = require('../errors/ConflictError');
const findConsumptionForecast = require('./findConsumptionForecast');

class UpdateConsumptionForecastService {
    constructor(consumptionForecastRepository, forecastEntryReferenceValidator) {
        this.consumptionForecastRepository = consumptionForecastRepository;
        this.forecastEntryReferenceValidator = forecastEntryReferenceValidator;
    }

    // `version`, when sent, is the version the Manager edited: a stale
    // version is rejected instead of overwriting someone else's changes.
    async execute(id, { name, startDate, endDate, entries, version }) {
        const forecast = await findConsumptionForecast(
            this.consumptionForecastRepository,
            id
        );

        if (version !== undefined && version !== forecast.version) {
            throw new ConflictError(
                `A previsão foi alterada entretanto (versão atual ${forecast.version}). Recarregue-a antes de editar.`
            );
        }

        const previousVersion = forecast.version;

        forecast.replace({ name, startDate, endDate, entries });

        await this.forecastEntryReferenceValidator.validate(forecast.entries);

        const saved = await this.consumptionForecastRepository.update(
            forecast,
            previousVersion
        );

        if (!saved) {
            throw new ConflictError(
                'A previsão foi alterada ou removida entretanto. Recarregue-a antes de editar.'
            );
        }

        return saved;
    }
}

module.exports = UpdateConsumptionForecastService;
