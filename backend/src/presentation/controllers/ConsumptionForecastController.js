function toSummary(forecast) {
    const { entries, ...summary } = forecast.toJSON();

    return { ...summary, entryCount: entries.length };
}

// WEB07: consumption forecasts (Manager only).
class ConsumptionForecastController {
    constructor({
        createConsumptionForecastService,
        getConsumptionForecastService,
        searchConsumptionForecastsService,
        updateConsumptionForecastService,
        deleteConsumptionForecastService
    }) {
        this.createConsumptionForecastService = createConsumptionForecastService;
        this.getConsumptionForecastService = getConsumptionForecastService;
        this.searchConsumptionForecastsService = searchConsumptionForecastsService;
        this.updateConsumptionForecastService = updateConsumptionForecastService;
        this.deleteConsumptionForecastService = deleteConsumptionForecastService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.update = this.update.bind(this);
        this.delete = this.delete.bind(this);
    }

    async create(req, res) {
        const forecast = await this.createConsumptionForecastService.execute(req.body);

        return res
            .status(201)
            .location(`/api/consumption-forecasts/${forecast.id}`)
            .json(forecast.toJSON());
    }

    async list(req, res) {
        const forecasts = await this.searchConsumptionForecastsService.execute();

        return res.status(200).json({
            count: forecasts.length,
            forecasts: forecasts.map(toSummary)
        });
    }

    async getById(req, res) {
        const forecast = await this.getConsumptionForecastService.execute(req.params.id);

        return res.status(200).json(forecast.toJSON());
    }

    async update(req, res) {
        const forecast = await this.updateConsumptionForecastService.execute(
            req.params.id,
            req.body
        );

        return res.status(200).json(forecast.toJSON());
    }

    async delete(req, res) {
        await this.deleteConsumptionForecastService.execute(req.params.id);

        return res.status(204).send();
    }
}

module.exports = ConsumptionForecastController;
