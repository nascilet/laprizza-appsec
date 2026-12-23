'use strict';

const ConflictError = require('../errors/ConflictError');
const ClientReference = require('../../domain/order/ClientReference');
const DeliveryMarkerAssignment = require('../../domain/order/DeliveryMarkerAssignment');
const Order = require('../../domain/order/Order');
const PizzaWorkItem = require('../../domain/order/PizzaWorkItem');
const { generateOrderAccessToken } = require('./orderAccessToken');
const { submissionScope, requireIdempotencyKey, toFulfilment, fingerprintOf } = require('./orderRequest');

const ACCEPTANCE_SEQUENCE = 'pizzaAcceptance';

// The accepted submission is the confirmation. The order, the marker
// reservation and the queued pizzas are written in one transaction. Stock is
// not changed (consumption stays in AI01).
class SubmitOrderService {
    constructor({
        orderSnapshotAssembler,
        orderRepository,
        pizzaWorkItemRepository,
        deliveryMarkerAssignmentRepository,
        orderNumberGenerator,
        sequenceGenerator,
        idGenerator,
        transactionManager
    }) {
        this.orderSnapshotAssembler = orderSnapshotAssembler;
        this.orderRepository = orderRepository;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.deliveryMarkerAssignmentRepository = deliveryMarkerAssignmentRepository;
        this.orderNumberGenerator = orderNumberGenerator;
        this.sequenceGenerator = sequenceGenerator;
        this.idGenerator = idGenerator;
        this.transactionManager = transactionManager;
    }

    // The guest access token is only returned when the order is created.
    async execute({ items, fulfilment, idempotencyKey }, { client } = {}) {
        const key = requireIdempotencyKey(idempotencyKey);
        const scope = submissionScope(client);
        const fingerprint = fingerprintOf({ items, fulfilment });

        const previous = await this.orderRepository.findBySubmission(scope, key);

        if (previous) {
            return this.replay(previous, fingerprint);
        }

        const requestedFulfilment = toFulfilment(fulfilment);
        const lines = await this.orderSnapshotAssembler.assemble(items);
        const pizzaCount = lines.reduce((total, line) => total + line.quantity, 0);

        const guestToken = client.kind === ClientReference.KINDS.GUEST ? generateOrderAccessToken() : null;
        const clientReference = guestToken
            ? ClientReference.guest(guestToken.hash)
            : ClientReference.account({ customerNumber: client.customerNumber, userId: client.userId });

        try {
            const result = await this.transactionManager.runInTransaction(async transaction => {
                // Checked before reserving the marker, so a retry never conflicts with itself.
                const accepted = await this.orderRepository.findBySubmission(scope, key, transaction);

                if (accepted) {
                    return { replayed: accepted };
                }

                const orderNumber = await this.orderNumberGenerator.nextOrderNumber(transaction);
                const firstSequence = await this.sequenceGenerator.reserveRange(
                    ACCEPTANCE_SEQUENCE,
                    pizzaCount,
                    transaction
                );
                // Read after the sequence is reserved, so confirmation times follow sequence order.
                const confirmedAt = new Date();

                const order = Order.confirm({
                    id: this.idGenerator.nextId(),
                    orderNumber,
                    client: clientReference,
                    fulfilment: requestedFulfilment,
                    items: lines,
                    submission: { scope, key, fingerprint },
                    confirmedAt
                });

                if (order.fulfilment.isTable) {
                    await this.deliveryMarkerAssignmentRepository.create(
                        DeliveryMarkerAssignment.assign({
                            id: this.idGenerator.nextId(),
                            markerCode: order.markerCode,
                            orderId: order.id,
                            orderNumber: order.orderNumber,
                            assignedAt: confirmedAt
                        }),
                        transaction
                    );
                }

                await this.orderRepository.insert(order, transaction);

                const workItems = PizzaWorkItem.fromOrder(order, firstSequence);

                await this.pizzaWorkItemRepository.insertMany(workItems, transaction);

                return { order, workItems };
            });

            if (result.replayed) {
                return this.replay(result.replayed, fingerprint);
            }

            return {
                order: result.order,
                workItems: result.workItems,
                created: true,
                accessToken: guestToken?.token ?? null
            };
        } catch (error) {
            // A concurrent retry of the same submission won the race.
            if (error instanceof ConflictError &&
                (error.code === 'DUPLICATE_SUBMISSION' || error.code === 'MARKER_IN_USE')) {
                const winner = await this.orderRepository.findBySubmission(scope, key);

                if (winner) {
                    return this.replay(winner, fingerprint);
                }
            }

            throw error;
        }
    }

    async replay(order, fingerprint) {
        if (!order.isSubmissionOf(fingerprint)) {
            throw new ConflictError(
                'Esta chave de idempotência já foi usada para submeter uma encomenda diferente.',
                'IDEMPOTENCY_KEY_REUSED'
            );
        }

        return {
            order,
            workItems: await this.pizzaWorkItemRepository.findByOrderId(order.id),
            created: false,
            accessToken: null
        };
    }
}

SubmitOrderService.ACCEPTANCE_SEQUENCE = ACCEPTANCE_SEQUENCE;

module.exports = SubmitOrderService;
