'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const CapturePlanningInputSnapshotService = require('../../../src/application/preparationPlanning/CapturePlanningInputSnapshotService');
const PlanningInputSnapshotAssembler = require('../../../src/application/preparationPlanning/PlanningInputSnapshotAssembler');
const ValidationError = require('../../../src/application/errors/ValidationError');
const PreparationTimingRules = require('../../../src/domain/preparationTiming/PreparationTimingRules');
const { planningInputSnapshotProblems } = require('../../../src/infrastructure/planning/planningContract');
const { pizza, workItems } = require('../helpers/preparationQueue');

const NOW = new Date('2026-12-09T19:32:00Z');

function definitions() {
    return {
        kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 3 },
        resources: [
            { id: 'employee-1', type: 'ASSEMBLY_EMPLOYEE', capacity: 1 },
            { id: 'oven-1', type: 'OVEN', capacity: 3 }
        ],
        availability: [],
        timingRules: PreparationTimingRules.draft({
            version: 'TR-001', ...PreparationTimingRules.SPECIFICATION_DEFAULTS, createdBy: 'manager-uuid', now: NOW
        })
    };
}

function subject({ queue = [], lines = [] } = {}) {
    const calls = { assembled: [] };
    let next = 0;
    const ids = ['9e1d4c2a-0b7f-4e3a-8c51-2f6d7a9b0c11', '3f6c1a52-8d1e-4b7a-9c20-5e8f0d4b7a11'];

    const service = new CapturePlanningInputSnapshotService({
        getPreparationDefinitionsService: { execute: async () => definitions() },
        pizzaWorkItemRepository: { searchOpenGroups: async () => queue },
        planningInputSnapshotRepository: { create: async snapshot => snapshot },
        planningInputSnapshotAssembler: new PlanningInputSnapshotAssembler(),
        orderSnapshotAssembler: {
            assemble: async items => {
                calls.assembled.push(items);
                return lines;
            }
        },
        idGenerator: { nextId: () => ids[next++] }
    });

    return { service, calls };
}

describe('AI08 - CapturePlanningInputSnapshotService with simulated special pizzas', () => {
    test('a special pizza joins the snapshot as a synthetic group confirmed now', async () => {
        const { service, calls } = subject({
            queue: workItems({ orderNumber: 'ORD-000101', markerCode: 'M07', confirmedAt: new Date('2026-12-09T19:30:00Z') }),
            lines: [{ lineNo: 1, quantity: 2, pizza: pizza({ doughUnits: 2, toppings: 1, name: 'Especial' }) }]
        });
        const requested = [{ kind: 'PERSONALIZED', components: ['PRD-DOUGH', 'PRD-SAUCE'], pizzaSizeCode: 'MEDIUM', quantity: 2 }];

        const content = (await service.execute({ horizonSeconds: 1800, simulatedPizzas: requested, now: NOW })).toContract();

        assert.deepEqual(planningInputSnapshotProblems(content), []);
        assert.deepEqual(calls.assembled, [requested]);
        assert.equal(content.simulation, true);

        const special = content.groups.find(group => group.groupId.startsWith('SIM-'));
        assert.equal(special.groupId, 'SIM-9e1d4c2a-0b7f-4e3a-8c51-2f6d7a9b0c11');
        assert.equal(special.kind, 'SYNTHETIC');
        assert.equal(special.simulation, true);
        assert.equal('markerCode' in special, false);
        assert.equal(special.confirmedOffsetS, 0);
        assert.deepEqual(special.workItems.map(item => [item.workItemId, item.status, item.pizza.kind, item.pizza.doughUnits]), [
            ['SIM-9e1d4c2a-0b7f-4e3a-8c51-2f6d7a9b0c11-01', 'PENDING', 'SPECIAL', 2],
            ['SIM-9e1d4c2a-0b7f-4e3a-8c51-2f6d7a9b0c11-02', 'PENDING', 'SPECIAL', 2]
        ]);

        const real = content.groups.find(group => group.groupId === 'ORD-000101');
        assert.equal(real.simulation, false);
        assert.equal(real.markerCode, 'M07');
    });

    test('without special pizzas the catalogue is not consulted and the snapshot is operational', async () => {
        const { service, calls } = subject({
            queue: workItems({ orderNumber: 'ORD-000101', confirmedAt: new Date('2026-12-09T19:30:00Z') })
        });

        const content = (await service.execute({ horizonSeconds: 1800, now: NOW })).toContract();

        assert.equal(content.simulation, false);
        assert.deepEqual(calls.assembled, []);
    });

    test('at most five special pizzas are simulated in one request', async () => {
        const { service } = subject();

        await assert.rejects(
            service.execute({
                horizonSeconds: 1800,
                simulatedPizzas: [{ kind: 'PREDEFINED', productId: 'p', pizzaSizeCode: 'MEDIUM', quantity: 6 }],
                now: NOW
            }),
            error => error instanceof ValidationError && error.details[0].code === 'TOO_MANY_SIMULATED_PIZZAS'
        );
    });
});
