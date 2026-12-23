class SearchPlanningExecutionsService {
    constructor(planningExecutionRepository) {
        this.planningExecutionRepository = planningExecutionRepository;
    }

    async execute({ forecastId } = {}) {
        const executions = await this.planningExecutionRepository.search({ forecastId });

        for (const execution of executions) {
            if (execution.failIfStale()) {
                await this.planningExecutionRepository.save(execution);
            }
        }

        return executions;
    }
}

module.exports = SearchPlanningExecutionsService;
