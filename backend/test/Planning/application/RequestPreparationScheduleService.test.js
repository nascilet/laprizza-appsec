'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const RequestPreparationScheduleService = require('../../../src/application/preparationPlanning/RequestPreparationScheduleService');
const PlanningError = require('../../../src/application/errors/PlanningError');
const ValidationError = require('../../../src/application/errors/ValidationError');

const SNAPSHOT_ID = 'PIS-3f6c1a52-8d1e-4b7a-9c20-5e8f0d4b7a11';
const PREVIOUS_ID = 'PIS-8a41c2d0-5b7e-4f19-a3c6-2d9e0f1b4c77';

function service(answer, { simulation = false } = {}) {
    const calls = [];
    const capture = { execute: async args => { calls.push(['capture', args]); return { id: SNAPSHOT_ID, simulation }; } };
    // Results carry the activities required by the contract (BCK14 stores them).
    const planningService = { schedule: async request => { calls.push(['schedule', request]); return { activities: [], ...answer(request) }; } };
    const planningInputSnapshotRepository = { findById: async id => (id === PREVIOUS_ID ? { id } : null) };
    const preparationPlanRepository = { create: async plan => { calls.push(['store', plan.status]); return plan; } };
    const idGenerator = { nextId: () => '7b1e4c2a-9d3f-4a6b-8c5e-1f2a3b4c5d6e' };

    return {
        calls,
        subject: new RequestPreparationScheduleService({
            capturePlanningInputSnapshotService: capture, planningService, planningInputSnapshotRepository,
            preparationPlanRepository, idGenerator
        })
    };
}

describe('AI07 - RequestPreparationScheduleService', () => {
    test('captures a snapshot, requests the schedule and returns it as Proposed', async () => {
        const { calls, subject } = service(request => ({ snapshotId: request.snapshotId, feasible: true }));

        const proposal = await subject.execute({
            horizonSeconds: 1800,
            algorithm: { id: 'EXHAUSTIVE' },
            computationBudget: { maxMillis: 10000, maxItems: 8 }
        });

        assert.equal(proposal.status, 'PROPOSED');
        assert.equal(proposal.snapshotId, SNAPSHOT_ID);
        assert.deepEqual(calls[0], ['capture', { horizonSeconds: 1800, simulatedPizzas: [] }]);
        assert.deepEqual(calls[1], ['schedule', {
            contractVersion: 'laprizza.preparation-planning/v1',
            snapshotId: SNAPSHOT_ID,
            algorithm: { id: 'EXHAUSTIVE', parameters: {} },
            computationBudget: { maxMillis: 10000, maxItems: 8 }
        }]);
    });

    test('the baseline is requested without a budget', async () => {
        const { calls, subject } = service(request => ({ snapshotId: request.snapshotId }));

        await subject.execute({ horizonSeconds: 3600, algorithm: { id: 'BASELINE', parameters: {} } });

        assert.equal('computationBudget' in calls[1][1], false);
    });

    test('a result for another snapshot is a contract violation', async () => {
        const { subject } = service(() => ({ snapshotId: 'PIS-00000000-0000-0000-0000-000000000000' }));

        await assert.rejects(
            subject.execute({ horizonSeconds: 3600, algorithm: { id: 'BASELINE' } }),
            error => error instanceof PlanningError && error.kind === PlanningError.KINDS.CONTRACT_VIOLATION
        );
    });
});

describe('AI08 - revising a schedule', () => {
    const baseline = { snapshotId: PREVIOUS_ID, activities: [] };

    test('the previous result is sent with the new snapshot and the revision is returned', async () => {
        const { calls, subject } = service(request => ({ snapshotId: request.snapshotId, revision: { comparedGroups: [] } }));

        const proposal = await subject.execute({ horizonSeconds: 1800, algorithm: { id: 'BASELINE' }, baseline });

        assert.equal(calls[1][1].baseline, baseline);
        assert.equal(proposal.status, 'PROPOSED');
        assert.equal(proposal.baselineSnapshotId, PREVIOUS_ID);
        assert.deepEqual(proposal.result.revision, { comparedGroups: [] });
    });

    test('a previous plan from an unknown snapshot is rejected before capturing anything', async () => {
        const { calls, subject } = service(() => assert.fail('must not schedule'));

        await assert.rejects(
            subject.execute({
                horizonSeconds: 1800,
                algorithm: { id: 'BASELINE' },
                baseline: { snapshotId: 'PIS-00000000-0000-0000-0000-000000000000' }
            }),
            error => error instanceof ValidationError && error.details[0].code === 'BASELINE_SNAPSHOT_UNKNOWN'
        );
        assert.equal(calls.length, 0);
    });

    test('a result without the revision breaks the contract', async () => {
        const { subject } = service(request => ({ snapshotId: request.snapshotId }));

        await assert.rejects(
            subject.execute({ horizonSeconds: 1800, algorithm: { id: 'BASELINE' }, baseline }),
            error => error instanceof PlanningError && error.kind === PlanningError.KINDS.CONTRACT_VIOLATION
        );
    });

    test('simulated special pizzas are captured and mark the proposal as a simulation', async () => {
        const { calls, subject } = service(request => ({ snapshotId: request.snapshotId }), { simulation: true });
        const simulatedPizzas = [{ kind: 'PREDEFINED', productId: 'p', pizzaSizeCode: 'MEDIUM', quantity: 1 }];

        const proposal = await subject.execute({ horizonSeconds: 1800, algorithm: { id: 'BASELINE' }, simulatedPizzas });

        assert.deepEqual(calls[0], ['capture', { horizonSeconds: 1800, simulatedPizzas }]);
        assert.equal(proposal.simulation, true);
    });
});
