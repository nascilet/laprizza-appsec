'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const PreparationPlan = require('../../../src/domain/preparationPlanning/PreparationPlan');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const { result: EXAMPLE_RESULT } = require('../../../../docs/contracts/preparation-planning-v1.example.json');

const NOW = new Date('2026-12-13T12:00:00Z');
const ACTIVE_VERSIONS = {
    kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 3 },
    timingRulesVersion: 'TR-001'
};
const PIZZAS = ['ORD-000102-02', 'ORD-000103-01', 'ORD-000102-01', 'ORD-000101-02', 'ORD-000101-03', 'ORD-000101-01'];

let sequence = 0;

function planId() {
    sequence += 1;
    return PreparationPlan.idFrom(`00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`);
}

function propose(changes = {}) {
    const result = { ...structuredClone(EXAMPLE_RESULT), ...changes };

    return PreparationPlan.propose({ id: planId(), snapshotId: result.snapshotId, simulation: result.simulation, result, now: NOW });
}

function saved(changes = {}) {
    const plan = propose(changes);
    plan.save({ actor: 'manager-1', now: NOW, activeVersions: ACTIVE_VERSIONS });
    return plan;
}

function active(changes = {}) {
    const plan = saved(changes);
    plan.activate({ actor: 'manager-1', now: NOW });
    return plan;
}

const pending = (ids) => ids.map((id) => ({ id, status: 'PENDING' }));

describe('BCK14 - PreparationPlan', () => {
    describe('proposal', () => {
        test('starts PROPOSED, keeps the result and expires after one day', () => {
            const plan = propose();

            assert.equal(plan.status, 'PROPOSED');
            assert.match(plan.id, /^PLN-/);
            assert.equal(plan.expiresAt.getTime() - NOW.getTime(), 24 * 60 * 60 * 1000);
            assert.deepEqual(plan.kitchenConfiguration, ACTIVE_VERSIONS.kitchenConfiguration);
            assert.equal(plan.timingRulesVersion, 'TR-001');
            assert.equal(plan.algorithm.id, 'EXHAUSTIVE');
            assert.deepEqual(plan.result, EXAMPLE_RESULT);
        });

        test('the stored result cannot be changed through the plan', () => {
            const plan = propose();
            const copy = plan.result;

            copy.activities[0].resourceId = 'oven-99';

            assert.equal(plan.result.activities[0].resourceId, EXAMPLE_RESULT.activities[0].resourceId);
        });

        test('rejects an invalid identifier or a result of another snapshot', () => {
            assert.throws(
                () => PreparationPlan.propose({ id: 'plan-1', snapshotId: EXAMPLE_RESULT.snapshotId, result: EXAMPLE_RESULT, now: NOW }),
                DomainValidationError
            );
            assert.throws(
                () => PreparationPlan.propose({ id: planId(), snapshotId: 'PIS-other', result: EXAMPLE_RESULT, now: NOW }),
                DomainValidationError
            );
        });

        test('builds one allocation per pizza with its employee, oven and slot', () => {
            const allocations = propose().allocations();

            assert.deepEqual(allocations.map((allocation) => allocation.workItemId).sort(), [...PIZZAS].sort());

            for (const allocation of allocations) {
                assert.ok(allocation.assemblyResourceId);
                assert.ok(allocation.ovenResourceId);
                assert.ok(Number.isInteger(allocation.ovenSlot));
                assert.ok(allocation.endOffsetS > allocation.startOffsetS);
            }
        });
    });

    describe('save', () => {
        test('records the author and time and becomes SAVED', () => {
            const plan = saved();

            assert.equal(plan.status, 'SAVED');
            assert.equal(plan.savedBy, 'manager-1');
            assert.deepEqual(plan.savedAt, NOW);
        });

        test('refuses a plan that is not PROPOSED', () => {
            assert.equal(saved().saveRefusal({ now: NOW, activeVersions: ACTIVE_VERSIONS }).code, 'INVALID_TRANSITION');
        });

        test('refuses an expired proposal', () => {
            const later = new Date(NOW.getTime() + PreparationPlan.PROPOSAL_LIFETIME_MS);

            assert.equal(propose().saveRefusal({ now: later, activeVersions: ACTIVE_VERSIONS }).code, 'PLAN_EXPIRED');
        });

        test('refuses an infeasible proposal', () => {
            assert.equal(propose({ feasible: false }).saveRefusal({ now: NOW, activeVersions: ACTIVE_VERSIONS }).code, 'PLAN_INFEASIBLE');
        });

        test('refuses a proposal calculated with another kitchen revision or timing rules', () => {
            const otherRevision = { ...ACTIVE_VERSIONS, kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 4 } };
            const otherRules = { ...ACTIVE_VERSIONS, timingRulesVersion: 'TR-002' };

            assert.equal(propose().saveRefusal({ now: NOW, activeVersions: otherRevision }).code, 'PLAN_STALE');
            assert.equal(propose().saveRefusal({ now: NOW, activeVersions: otherRules }).code, 'PLAN_STALE');
            assert.throws(() => propose().save({ actor: 'm', now: NOW, activeVersions: otherRules }), DomainValidationError);
        });
    });

    describe('activation', () => {
        test('a saved plan whose pizzas are still pending can be activated', () => {
            const plan = saved();

            assert.equal(plan.activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: pending(PIZZAS) }), null);

            plan.activate({ actor: 'manager-2', now: NOW, replacedPlanIds: ['PLN-old'], reason: 'Nova encomenda' });

            assert.equal(plan.status, 'ACTIVE');
            assert.equal(plan.activatedBy, 'manager-2');
            assert.deepEqual(plan.supersedes, ['PLN-old']);
        });

        test('only a SAVED plan can be activated; a SUPERSEDED plan never again', () => {
            const replaced = active();
            replaced.supersede({ byPlanId: 'PLN-new', now: NOW });

            assert.equal(propose().activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: pending(PIZZAS) }).code, 'INVALID_TRANSITION');
            assert.equal(replaced.activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: pending(PIZZAS) }).code, 'INVALID_TRANSITION');
            assert.throws(() => replaced.activate({ actor: 'm', now: NOW }), DomainValidationError);
        });

        test('a simulated plan is never activated', () => {
            assert.equal(saved({ simulation: true }).activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: pending(PIZZAS) }).code, 'PLAN_SIMULATED');
        });

        test('is stale when the kitchen revision changed', () => {
            const changed = { ...ACTIVE_VERSIONS, kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 4 } };

            assert.equal(saved().activationRefusal({ activeVersions: changed, workItems: pending(PIZZAS) }).code, 'PLAN_STALE');
        });

        test('is stale when a pizza planned as unstarted has started or no longer exists', () => {
            const plan = saved();
            const started = pending(PIZZAS).map((item) => (item.id === 'ORD-000103-01' ? { ...item, status: 'IN_PROGRESS' } : item));
            const missing = pending(PIZZAS.filter((id) => id !== 'ORD-000101-01'));

            const startedRefusal = plan.activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: started });
            assert.equal(startedRefusal.code, 'PLAN_STALE');
            assert.deepEqual(startedRefusal.workItemIds, ['ORD-000103-01']);
            assert.deepEqual(plan.activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: missing }).workItemIds, ['ORD-000101-01']);
        });

        test('fixed activities may already be in progress or completed', () => {
            const result = structuredClone(EXAMPLE_RESULT);
            result.activities = result.activities.map((activity) =>
                (activity.workItemId === 'ORD-000101-01' ? { ...activity, fixed: true } : activity));
            const plan = saved({ activities: result.activities });
            const items = pending(PIZZAS).map((item) => (item.id === 'ORD-000101-01' ? { ...item, status: 'COMPLETED' } : item));

            assert.equal(plan.activationRefusal({ activeVersions: ACTIVE_VERSIONS, workItems: items }), null);
        });
    });

    describe('replacement', () => {
        test('a plan covering every unfinished pizza of the Active plan replaces it', () => {
            const replaced = active();
            const replacement = saved();

            assert.equal(replacement.replacementRefusal({ activePlans: [replaced], workItems: pending(PIZZAS) }), null);

            replaced.supersede({ byPlanId: replacement.id, now: NOW });

            assert.equal(replaced.status, 'SUPERSEDED');
            assert.equal(replaced.supersededBy, replacement.id);
        });

        test('refuses to lose the allocation of a pizza that is not completed', () => {
            const replaced = active();
            const partial = structuredClone(EXAMPLE_RESULT);
            partial.activities = partial.activities.filter((activity) => activity.workItemId !== 'ORD-000101-01');
            const replacement = saved({ activities: partial.activities });

            const refusal = replacement.replacementRefusal({ activePlans: [replaced], workItems: pending(PIZZAS) });

            assert.equal(refusal.code, 'ALLOCATION_WOULD_BE_LOST');
            assert.deepEqual(refusal.workItemIds, ['ORD-000101-01']);
        });

        test('a completed pizza no longer needs an allocation', () => {
            const replaced = active();
            const partial = structuredClone(EXAMPLE_RESULT);
            partial.activities = partial.activities.filter((activity) => activity.workItemId !== 'ORD-000101-01');
            const replacement = saved({ activities: partial.activities });
            const items = pending(PIZZAS).map((item) => (item.id === 'ORD-000101-01' ? { ...item, status: 'COMPLETED' } : item));

            assert.equal(replacement.replacementRefusal({ activePlans: [replaced], workItems: items }), null);
        });
    });
});
