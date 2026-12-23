const NotFoundError = require('../errors/NotFoundError');

class GetPlanningExecutionService {
    constructor(planningExecutionRepository) {
        this.planningExecutionRepository = planningExecutionRepository;
    }

    async execute(id) {
        const execution = await this.planningExecutionRepository.findById(id);

        if (!execution) {
            throw new NotFoundError('Execução não encontrada.');
        }

        // Reported as failed when it was interrupted (never stored as RUNNING forever).
        if (execution.failIfStale()) {
            await this.planningExecutionRepository.save(execution);
        }

        return execution;
    }
}

module.exports = GetPlanningExecutionService;
