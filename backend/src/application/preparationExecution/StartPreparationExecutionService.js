'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const PizzaWorkItem = require('../../domain/order/PizzaWorkItem');
const PreparationExecution = require('../../domain/preparationExecution/PreparationExecution');


class StartPreparationExecutionService {
    constructor({
                    pizzaWorkItemRepository,
                    preparationPlanRepository,
                    preparationExecutionRepository,
                    kitchenConfigurationRepository,
                    startPizzaWorkItemService,
                    idGenerator,
                    transactionManager
                }) {
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.preparationPlanRepository = preparationPlanRepository;
        this.preparationExecutionRepository = preparationExecutionRepository;
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.startPizzaWorkItemService = startPizzaWorkItemService;
        this.idGenerator = idGenerator;
        this.transactionManager = transactionManager;
    }

    async execute({ workItemId, assemblyResourceId, ovenResourceId = null, ovenSlot = null, reason = null, actor, now = new Date() }) {
        const kitchen = await this.kitchenConfigurationRepository.findActive();

        const execution = await this.transactionManager.runInTransaction(async (transaction) => {
            const workItem = await this.pizzaWorkItemRepository.findById(workItemId, transaction);

            if (!workItem) {
                throw new NotFoundError('Pizza não encontrada.');
            }

            if (workItem.status === PizzaWorkItem.STATUSES.IN_PROGRESS) {
                throw new ConflictError(`A pizza ${workItem.id} já está em preparação.`, 'EXECUTION_ALREADY_ACTIVE');
            }

            if (workItem.status !== PizzaWorkItem.STATUSES.PENDING) {
                throw new ConflictError(`A pizza ${workItem.id} já foi concluída.`, 'WORK_NOT_ELIGIBLE');
            }

            const plans = await this.preparationPlanRepository.findActiveCovering([workItem.id], transaction);

            if (plans.length !== 1) {
                throw new ConflictError(`A pizza ${workItem.id} não tem um plano ativo.`, 'NO_ACTIVE_PLAN');
            }

            const plan = plans[0];
            const planned = plan.kitchenConfiguration;

            if (!kitchen || kitchen.code !== planned.code || kitchen.revision !== planned.revision) {
                throw new ConflictError(
                    'O plano ativo foi calculado para outra configuração da cozinha. Peça um novo plano.',
                    'PLAN_STALE'
                );
            }

            const allocation = plan.allocations().find((candidate) => candidate.workItemId === workItem.id);
            const origin = new Date(plan.result.planOrigin).getTime();

            const started = PreparationExecution.start({
                id: PreparationExecution.idFrom(this.idGenerator.nextId()),
                workItem,
                plan,
                allocation: {
                    ...allocation,
                    startsAt: Number.isNaN(origin) ? null : new Date(origin + allocation.startOffsetS * 1000).toISOString()
                },
                resources: kitchen.operationalResources,
                actual: { assemblyResourceId, ovenResourceId, ovenSlot },
                reason,
                actor,
                now
            });

            await this.startPizzaWorkItemService.execute({ workItemId: workItem.id, now }, transaction);

            return this.preparationExecutionRepository.create(started, transaction);
        });

        return execution.toJSON();
    }
}

module.exports = StartPreparationExecutionService;