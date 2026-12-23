'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const PizzaWorkItem = require('../../domain/order/PizzaWorkItem');

// For BCK18. Completing the last pizza of an order makes it READY and releases
// its marker. Uses the caller's transaction when one is given.
class CompletePizzaWorkItemService {
    constructor({
        orderRepository,
        pizzaWorkItemRepository,
        deliveryMarkerAssignmentRepository,
        transactionManager
    }) {
        this.orderRepository = orderRepository;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.deliveryMarkerAssignmentRepository = deliveryMarkerAssignmentRepository;
        this.transactionManager = transactionManager;
    }

    async execute({ workItemId, expectedVersion = null }, transaction = null) {
        const work = async tx => {
            const workItem = await this.pizzaWorkItemRepository.findById(workItemId, tx);

            if (!workItem) {
                throw new NotFoundError('Pizza não encontrada.');
            }

            if (expectedVersion !== null && workItem.version !== expectedVersion) {
                throw new ConflictError('A pizza foi alterada entretanto. Volte a carregá-la.', 'STALE_VERSION');
            }

            if (workItem.status !== PizzaWorkItem.STATUSES.IN_PROGRESS) {
                throw new ConflictError(`A pizza ${workItem.id} não está em preparação.`, 'INVALID_TRANSITION');
            }

            const now = new Date();
            workItem.complete(now);
            await this.pizzaWorkItemRepository.save(workItem, tx);

            const order = await this.orderRepository.findById(workItem.orderId, tx);
            const pizzas = await this.pizzaWorkItemRepository.findByOrderId(order.id, tx);
            const allCompleted = pizzas.every(pizza => pizza.id === workItem.id || pizza.isCompleted);

            if (!allCompleted) {
                return { workItem, order, releasedMarker: null };
            }

            order.markReady(now);
            await this.orderRepository.save(order, tx);

            const assignment = await this.deliveryMarkerAssignmentRepository.findActiveByOrderId(order.id, tx);

            if (assignment) {
                assignment.release({ now });
                await this.deliveryMarkerAssignmentRepository.save(assignment, tx);
            }

            return { workItem, order, releasedMarker: assignment };
        };

        return transaction ? work(transaction) : this.transactionManager.runInTransaction(work);
    }
}

module.exports = CompletePizzaWorkItemService;
