class SearchConsumptionForecastsService {
    constructor(consumptionForecastRepository) {
        this.consumptionForecastRepository = consumptionForecastRepository;
    }

    async execute() {
        return this.consumptionForecastRepository.search();
    }
}

module.exports = SearchConsumptionForecastsService;
