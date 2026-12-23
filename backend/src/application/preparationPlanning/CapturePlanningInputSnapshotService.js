'use strict';

const ValidationError = require('../errors/ValidationError');
const PlanningInputSnapshot = require('../../domain/preparationPlanning/PlanningInputSnapshot');
const serviceGroup = require('../../domain/order/serviceGroup');

const MAX_SIMULATED_PIZZAS = 5;

// AI07 (ADR-0025): captures the planning inputs of this moment in one
// immutable snapshot. Reading the queue and the kitchen definitions changes
// nothing; only the snapshot itself is stored.
//
// AI08/VIS10: simulated special pizzas join the snapshot as one synthetic
// "SIM-" group confirmed at the capture instant. They are validated with the
// catalogue rules used for orders (BCK12), but no order, marker, execution or
// stock change is created for them.
class CapturePlanningInputSnapshotService {
    constructor({
        getPreparationDefinitionsService,
        pizzaWorkItemRepository,
        planningInputSnapshotRepository,
        planningInputSnapshotAssembler,
        orderSnapshotAssembler,
        idGenerator
    }) {
        this.getPreparationDefinitionsService = getPreparationDefinitionsService;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
        this.planningInputSnapshotRepository = planningInputSnapshotRepository;
        this.planningInputSnapshotAssembler = planningInputSnapshotAssembler;
        this.orderSnapshotAssembler = orderSnapshotAssembler;
        this.idGenerator = idGenerator;
    }

    async execute({ horizonSeconds, simulatedPizzas = [], now = new Date() }) {
        const to = new Date(now.getTime() + horizonSeconds * 1000);
        const [definitions, workItems, simulated] = await Promise.all([
            this.getPreparationDefinitionsService.execute({ from: now, to }),
            this.pizzaWorkItemRepository.searchOpenGroups(),
            this.#simulatedWorkItems(simulatedPizzas, now)
        ]);

        const snapshot = this.planningInputSnapshotAssembler.assemble({
            id: PlanningInputSnapshot.idFrom(this.idGenerator.nextId()),
            capturedAt: now,
            horizonSeconds,
            definitions,
            workItems: [...workItems, ...simulated]
        });

        return this.planningInputSnapshotRepository.create(snapshot);
    }

    async #simulatedWorkItems(requested, now) {
        if (!Array.isArray(requested) || requested.length === 0) {
            return [];
        }

        const count = requested.reduce((total, item) => total + (Number.isSafeInteger(item?.quantity) ? item.quantity : 1), 0);

        if (count > MAX_SIMULATED_PIZZAS) {
            throw new ValidationError(
                `Um pedido de planeamento aceita no máximo ${MAX_SIMULATED_PIZZAS} pizzas especiais simuladas.`,
                [{
                    path: 'simulatedPizzas',
                    code: 'TOO_MANY_SIMULATED_PIZZAS',
                    message: `No máximo ${MAX_SIMULATED_PIZZAS} pizzas especiais simuladas.`
                }]
            );
        }

        const lines = await this.orderSnapshotAssembler.assemble(
            requested.map(item => ({ ...item, quantity: item.quantity ?? 1 }))
        );
        const groupId = serviceGroup.synthetic(this.idGenerator.nextId());
        const items = [];

        for (const line of lines) {
            for (let unit = 0; unit < line.quantity; unit += 1) {
                const sequence = items.length + 1;

                items.push({
                    id: `${groupId}-${String(sequence).padStart(2, '0')}`,
                    serviceGroupId: groupId,
                    acceptanceSequence: sequence,
                    status: 'PENDING',
                    confirmedAt: now,
                    markerCode: null,
                    pizza: line.pizza
                });
            }
        }

        return items;
    }
}

CapturePlanningInputSnapshotService.MAX_SIMULATED_PIZZAS = MAX_SIMULATED_PIZZAS;

module.exports = CapturePlanningInputSnapshotService;
