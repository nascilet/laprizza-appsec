// WEB07: forecast executions and their results (Manager only).
class PlanningExecutionController {
    constructor({
        executeConsumptionForecastService,
        getPlanningExecutionService,
        searchPlanningExecutionsService
    }) {
        this.executeConsumptionForecastService = executeConsumptionForecastService;
        this.getPlanningExecutionService = getPlanningExecutionService;
        this.searchPlanningExecutionsService = searchPlanningExecutionsService;

        this.execute = this.execute.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
    }

    async execute(req, res) {
        const execution = await this.executeConsumptionForecastService.execute(
            req.params.id,
            req.body
        );

        return res
            .status(201)
            .location(`/api/planning-executions/${execution.id}`)
            .json(execution.toJSON());
    }

    async list(req, res) {
        const executions = await this.searchPlanningExecutionsService.execute({
            forecastId: req.query.forecastId
        });

        return res.status(200).json({
            count: executions.length,
            executions: executions.map(execution => execution.toSummary())
        });
    }

    async getById(req, res) {
        const execution = await this.getPlanningExecutionService.execute(req.params.id);

        return res.status(200).json(execution.toJSON());
    }
}

module.exports = PlanningExecutionController;
