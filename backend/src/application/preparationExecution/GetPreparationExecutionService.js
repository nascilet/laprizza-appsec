'use strict';

const NotFoundError = require('../errors/NotFoundError');

class GetPreparationExecutionService {
    constructor({ preparationExecutionRepository }) {
        this.preparationExecutionRepository = preparationExecutionRepository;
    }

    async execute(executionId) {
        const execution = await this.preparationExecutionRepository.findById(executionId);

        if (!execution) {
            throw new NotFoundError('A execução não existe.');
        }

        return execution.toJSON();
    }
}

module.exports = GetPreparationExecutionService;