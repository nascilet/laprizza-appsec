class PreparationExecutionRepository {
    async create(execution, transaction = null) {
        throw new Error('Not implemented.');
    }

    async save(execution, transaction = null) {
        throw new Error('Not implemented.');
    }

    async findById(id, transaction = null) {
        throw new Error('Not implemented.');
    }

    async isResourceInUse({ activity, resourceId, ovenSlot = null, exceptExecutionId }, transaction = null) {
        throw new Error('Not implemented.');
    }
}

module.exports = PreparationExecutionRepository;