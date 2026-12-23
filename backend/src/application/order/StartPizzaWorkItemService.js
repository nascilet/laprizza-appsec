'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const PizzaWorkItem = require('../../domain/order/PizzaWorkItem');

class StartPizzaWorkItemService {
    constructor({ orderRepository, pizzaWorkItemRepository, transactionManager }) {
        this.orderRepository = orderRepository;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.transactionManager = transactionManager;
    }

    async execute({ workItemId, expectedVersion = null, now = new Date() }, transaction = null) {
        const work = async tx => {
            const workItem = await this.pizzaWorkItemRepository.findById(workItemId, tx);

            if (!workItem) {
                throw new NotFoundError('Pizza não encontrada.');
            }

            if (expectedVersion !== null && workItem.version !== expectedVersion) {
                throw new ConflictError('A pizza foi alterada entretanto. Volte a carregá-la.', 'STALE_VERSION');
            }

            if (workItem.status !== PizzaWorkItem.STATUSES.PENDING) {
                throw new ConflictError(`A pizza ${workItem.id} já foi iniciada.`, 'INVALID_TRANSITION');
            }

            workItem.start(now);
            await this.pizzaWorkItemRepository.save(workItem, tx);

            const order = await this.orderRepository.findById(workItem.orderId, tx);

            if (order.startPreparation()) {
                await this.orderRepository.save(order, tx);
            }

            return workItem;
        };

        return transaction ? work(transaction) : this.transactionManager.runInTransaction(work);
    }
}

module.exports = StartPizzaWorkItemService;