'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const PreparationExecution = require('../../domain/preparationExecution/PreparationExecution');

function plannedActivity(plan, workItemId, activity) {
    const scheduled = plan?.result?.activities?.find(
        (candidate) => candidate.workItemId === workItemId && candidate.activity === activity
    );

    if (!scheduled) {
        return null;
    }

    const origin = new Date(plan.result.planOrigin).getTime();
    const at = (offsetS) => (Number.isNaN(origin) ? null : new Date(origin + offsetS * 1000).toISOString());

    return {
        resourceId: scheduled.resourceId,
        ovenSlot: scheduled.slot ?? null,
        startsAt: at(scheduled.startOffsetS),
        endsAt: at(scheduled.endOffsetS),
        durationS: scheduled.durationS
    };
}


class RecordActivityProgressService {
    constructor({
                    preparationExecutionRepository,
                    preparationPlanRepository,
                    kitchenConfigurationRepository,
                    transactionManager
                }) {
        this.preparationExecutionRepository = preparationExecutionRepository;
        this.preparationPlanRepository = preparationPlanRepository;
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.transactionManager = transactionManager;
    }

    #replay(execution, operationId, requestKey) {
        const recorded = execution.eventFor(operationId);

        if (!recorded) {
            return null;
        }

        if (recorded.requestKey !== requestKey) {
            throw new ConflictError('Este identificador de operação já foi usado noutro evento.', 'OPERATION_ID_REUSED');
        }

        return { execution: execution.toJSON(), replayed: true };
    }

    async execute({
                      executionId,
                      activity,
                      type,
                      operationId,
                      version,
                      occurredAt = null,
                      resourceId = null,
                      ovenSlot = null,
                      reason = null,
                      source = PreparationExecution.SOURCES.STAFF,
                      actor,
                      now = new Date()
                  }) {
        const requestKey = PreparationExecution.requestKey({ activity, type, occurredAt, resourceId, ovenSlot, reason, source });

        try {
            return await this.transactionManager.runInTransaction(async (transaction) => {
                const execution = await this.preparationExecutionRepository.findById(executionId, transaction);

                if (!execution) {
                    throw new NotFoundError('A execução não existe.');
                }

                const replay = this.#replay(execution, operationId, requestKey);

                if (replay) {
                    return replay;
                }

                if (execution.version !== version) {
                    throw new ConflictError('A execução foi alterada entretanto. Volte a carregá-la.', 'STALE_VERSION');
                }

                const refusal = execution.activityEventRefusal({ activity, type });

                if (refusal) {
                    throw new ConflictError(refusal.message, refusal.code);
                }

                let resources = [];
                let planned = null;

                if (type === PreparationExecution.EVENT_TYPES.START) {
                    // The kitchen revision the plan was made for (BCK14 AC5).
                    const { code, revision } = execution.plan.kitchenConfiguration;
                    const kitchen = await this.kitchenConfigurationRepository.findRevision(code, revision);
                    const plan = await this.preparationPlanRepository.findById(execution.plan.planId, transaction);

                    resources = kitchen ? kitchen.operationalResources : [];
                    planned = plannedActivity(plan, execution.workItemId, activity);
                }

                const recorded = execution.recordActivityEvent({
                    operationId,
                    activity,
                    type,
                    occurredAt,
                    resourceId,
                    ovenSlot,
                    reason,
                    source,
                    actor,
                    resources,
                    planned,
                    now
                });

                if (type === PreparationExecution.EVENT_TYPES.START &&
                    await this.preparationExecutionRepository.isResourceInUse({
                        activity,
                        resourceId: recorded.resourceId,
                        ovenSlot: recorded.ovenSlot,
                        exceptExecutionId: execution.id
                    }, transaction)) {
                    throw new ConflictError(
                        `O recurso ${recorded.resourceId} está ocupado com outra pizza.`,
                        'RESOURCE_IN_USE'
                    );
                }

                const saved = await this.preparationExecutionRepository.save(execution, transaction);

                return { execution: saved.toJSON(), replayed: false };
            });
        } catch (error) {
            if (error instanceof ConflictError && error.code === 'STALE_VERSION') {
                const current = await this.preparationExecutionRepository.findById(executionId);
                const replay = current ? this.#replay(current, operationId, requestKey) : null;

                if (replay) {
                    return replay;
                }
            }

            throw error;
        }
    }
}

module.exports = RecordActivityProgressService;