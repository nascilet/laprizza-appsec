'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const PlanningInputSnapshotAssembler = require('../../../src/application/preparationPlanning/PlanningInputSnapshotAssembler');
const PreparationTimingRules = require('../../../src/domain/preparationTiming/PreparationTimingRules');
const { planningInputSnapshotProblems } = require('../../../src/infrastructure/planning/planningContract');
const { workItems } = require('../helpers/preparationQueue');

const NOW = new Date('2026-12-09T19:30:00.400Z');
const ID = 'PIS-3f6c1a52-8d1e-4b7a-9c20-5e8f0d4b7a11';

function definitions() {
    return {
        kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', name: 'Cozinha A', revision: 3 },
        resources: [
            { id: 'employee-1', type: 'ASSEMBLY_EMPLOYEE', name: 'E1', capacity: 1, sceneBinding: { equipmentId: 'x' } },
            { id: 'oven-1', type: 'OVEN', name: 'Forno 1', capacity: 3 }
        ],
        availability: [{
            id: 'RAC-1', resourceId: 'oven-1', unavailableSlots: 2,
            from: new Date('2026-12-09T19:30:00Z'), to: new Date('2026-12-09T19:32:00Z'),
            reason: 'Limpeza', createdBy: 'manager-uuid'
        }],
        timingRules: PreparationTimingRules.draft({
            version: 'TR-001', ...PreparationTimingRules.SPECIFICATION_DEFAULTS, createdBy: 'manager-uuid', now: NOW
        })
    };
}

function assemble(items, horizonSeconds = 3600) {
    return new PlanningInputSnapshotAssembler().assemble({
        id: ID, capturedAt: NOW, horizonSeconds, definitions: definitions(), workItems: items
    }).toContract();
}

describe('AI07 - PlanningInputSnapshotAssembler', () => {
    test('builds a snapshot that satisfies the planning contract', () => {
        const content = assemble(workItems({
            orderNumber: 'ORD-000101', markerCode: 'M07', confirmedAt: new Date('2026-12-09T19:28:00Z'),
            statuses: ['PENDING', 'PENDING']
        }));

        assert.deepEqual(planningInputSnapshotProblems(content), []);
        assert.equal(content.snapshotId, ID);
        assert.equal(content.planOrigin, '2026-12-09T19:30:00.000Z');
        assert.deepEqual(content.kitchenConfiguration, { code: 'laprizza-kitchen-conf-a', revision: 3 });
        assert.equal(content.timingRules.version, 'TR-001');
    });

    test('times are whole seconds from the plan origin', () => {
        const [group] = assemble(workItems({
            orderNumber: 'ORD-000101', markerCode: 'M07', confirmedAt: new Date('2026-12-09T19:28:00Z')
        })).groups;

        assert.equal(group.confirmedOffsetS, -120);
        assert.equal(group.workItems[0].releaseOffsetS, -120);
    });

    test('availability becomes blocking intervals with the unavailable slots', () => {
        const content = assemble([]);

        assert.deepEqual(content.blockingIntervals, [{
            changeId: 'RAC-1', resourceId: 'oven-1', unavailableSlots: 2, startOffsetS: 0, endOffsetS: 120, reason: 'Limpeza'
        }]);
    });

    test('complete groups keep their completed pizzas; finished groups are left out', () => {
        const confirmedAt = new Date('2026-12-09T19:20:00Z');
        const content = assemble([
            ...workItems({
                orderNumber: 'ORD-000101', markerCode: 'M07', confirmedAt, statuses: ['COMPLETED', 'PENDING'],
                startedAt: new Date('2026-12-09T19:22:00Z'), completedAt: new Date('2026-12-09T19:25:00Z')
            }),
            ...workItems({
                orderNumber: 'ORD-000102', confirmedAt, statuses: ['COMPLETED'], firstSequence: 5,
                startedAt: new Date('2026-12-09T19:22:00Z'), completedAt: new Date('2026-12-09T19:26:00Z')
            })
        ]);

        assert.deepEqual(content.groups.map(g => g.groupId), ['ORD-000101']);
        const [completed, pending] = content.groups[0].workItems;
        assert.equal(completed.status, 'COMPLETED');
        assert.equal(completed.completedOffsetS, -300);
        assert.equal(pending.status, 'PENDING');
    });

    test('orders not delivered to a table have no marker', () => {
        const [group] = assemble(workItems({ orderNumber: 'ORD-000103', confirmedAt: NOW })).groups;

        assert.equal(group.kind, 'NON_TABLE');
        assert.equal('markerCode' in group, false);
    });

    test('carries no customer data, client ids, prices or allergens', () => {
        const text = JSON.stringify(assemble(workItems({
            orderNumber: 'ORD-000101', markerCode: 'M07', confirmedAt: NOW
        })));

        for (const forbidden of ['orderId', 'customer', 'email', 'unitPrice', 'allergen', 'createdBy', 'manager-uuid', 'sceneBinding']) {
            assert.equal(text.includes(forbidden), false, forbidden);
        }
    });
});
