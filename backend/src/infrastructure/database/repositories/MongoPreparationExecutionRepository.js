const PreparationExecutionRepository = require('../../../application/interfaces/PreparationExecutionRepository');
const ConflictError = require('../../../application/errors/ConflictError');
const PreparationExecution = require('../../../domain/preparationExecution/PreparationExecution');
const PreparationExecutionModel = require('../models/PreparationExecutionModel');
const { isDuplicateKeyError } = require('../duplicateKey');
const saveVersioned = require('../versionedSave');

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new PreparationExecution({
        id: document._id,
        workItemId: document.workItemId,
        orderId: document.orderId,
        orderNumber: document.orderNumber,
        plan: document.plan,
        status: document.status,
        startedAt: document.startedAt,
        startedBy: document.startedBy,
        planned: {
            ...document.planned,
            startsAt: document.planned.startsAt ? document.planned.startsAt.toISOString() : null
        },
        actual: document.actual,
        departures: document.departures ?? [],
        departureReason: document.departureReason ?? null,
        activities: document.activities ?? null,
        events: document.events ?? [],
        version: document.version
    });
}

class MongoPreparationExecutionRepository extends PreparationExecutionRepository {
    async create(execution, transaction = null) {
        await PreparationExecutionModel.init();

        const { id, startDelaySeconds, activities, events, ...state } = execution.toJSON();

        try {
            await PreparationExecutionModel.create(
                [{ _id: id, ...state, activities: execution.activityStates(), events: execution.events }],
                { session: transaction }
            );
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                throw new ConflictError('Esta pizza já tem uma execução ativa.', 'EXECUTION_ALREADY_ACTIVE');
            }

            throw error;
        }

        return execution;
    }

    async save(execution, transaction = null) {
        await saveVersioned(
            PreparationExecutionModel,
            execution,
            { activities: execution.activityStates(), events: execution.events },
            transaction
        );

        return this.findById(execution.id, transaction);
    }

    async findById(id, transaction = null) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await PreparationExecutionModel.findById(id).session(transaction).lean());
    }

    async isResourceInUse({ activity, resourceId, ovenSlot = null, exceptExecutionId }, transaction = null) {
        const filter = {
            _id: { $ne: exceptExecutionId },
            [`activities.${activity}.status`]: 'IN_PROGRESS',
            [`activities.${activity}.resourceId`]: resourceId
        };

        if (activity === 'COOKING') {
            filter['activities.COOKING.ovenSlot'] = ovenSlot;
        }

        return (await PreparationExecutionModel.exists(filter).session(transaction)) !== null;
    }
}

module.exports = MongoPreparationExecutionRepository;