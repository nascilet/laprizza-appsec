// WEB07. Returns null when the execution does not exist.
class PlanningExecutionRepository {
    // Throws ConflictError while another execution of the same forecast is RUNNING.
    async create(execution) {
        throw new Error('Not implemented.');
    }

    // Stores the status, result and error of an existing execution.
    async save(execution) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    async findRunningByForecastId(forecastId) {
        throw new Error('Not implemented.');
    }

    // Most recent first; `forecastId` is optional.
    async search({ forecastId } = {}) {
        throw new Error('Not implemented.');
    }
}

module.exports = PlanningExecutionRepository;
