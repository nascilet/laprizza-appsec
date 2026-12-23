const PlanAllocationRepository = require('../../../application/interfaces/PlanAllocationRepository');
const ConflictError = require('../../../application/errors/ConflictError');
const PlanAllocationModel = require('../models/PlanAllocationModel');
const { isDuplicateKeyError } = require('../duplicateKey');

class MongoPlanAllocationRepository extends PlanAllocationRepository {
    async insertMany(allocations, transaction = null) {
        if (allocations.length === 0) {
            return allocations;
        }

        // The unique index must exist before the first activation.
        await PlanAllocationModel.init();

        try {
            await PlanAllocationModel.insertMany(
                allocations.map((allocation) => ({
                    _id: `${allocation.planId}:${allocation.workItemId}`,
                    ...allocation
                })),
                { session: transaction }
            );
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                throw new ConflictError(
                    'Outro plano ativo já aloca uma destas pizzas. Atualize a lista de planos.',
                    'ALLOCATION_CONFLICT'
                );
            }

            throw error;
        }

        return allocations;
    }

    async deleteByPlanId(planId, transaction = null) {
        await PlanAllocationModel.deleteMany({ planId }, { session: transaction });
    }

    async findAllocatedWorkItemIds(workItemIds) {
        const valid = Array.isArray(workItemIds) ? workItemIds.filter((id) => typeof id === 'string') : [];

        if (valid.length === 0) {
            return [];
        }

        return PlanAllocationModel.distinct('workItemId', { workItemId: { $in: valid } });
    }
}

module.exports = MongoPlanAllocationRepository;
