'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const PreparationPlan = require('../../../src/domain/preparationPlanning/PreparationPlan');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const { result: EXAMPLE_RESULT } = require('../../../../docs/contracts/preparation-planning-v1.example.json');

const NOW = new Date('2026-12-14T12:00:00Z');
const ACTIVE_VERSIONS = {
    kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 3 },
    timingRulesVersion: 'TR-001'
};

let sequence = 0;

function planId() {
    sequence += 1;
    return PreparationPlan.idFrom(`00000000-0000-4000-9000-${String(sequence).padStart(12, '0')}`);
}

function saved(changes = {}, { revisionOf = null } = {}) {
    const result = { ...structuredClone(EXAMPLE_RESULT), ...changes };
    const plan = PreparationPlan.propose({ id: planId(), snapshotId: result.snapshotId, simulation: result.simulation, result, now: NOW, revisionOf });
    plan.save({ actor: 'manager-1', now: NOW, activeVersions: ACTIVE_VERSIONS });
    return plan;
}

function active(changes = {}) {
    const plan = saved(changes);
    plan.activate({ actor: 'manager-1', now: NOW });
    return plan;
}

const activitiesWith = (update) => structuredClone(EXAMPLE_RESULT).activities.map(update);

describe('BCK15 - PreparationPlan amendments', () => {
    test('a revision remembers the Active plan it was calculated from', () => {
        const plan = saved({}, { revisionOf: 'PLN-00000000-0000-4000-9000-999999999999' });

        assert.equal(plan.revisionOf, 'PLN-00000000-0000-4000-9000-999999999999');
        assert.equal(plan.toSummary().revisionOf, plan.revisionOf);
    });

    describe('changesFrom', () => {
        test('the same schedule changes nothing', () => {
            assert.deepEqual(saved().changesFrom([active()]), []);
        });

        test('another oven is a reassignment with the old and new values', () => {
            const old = active();
            const revised = saved({
                activities: activitiesWith((activity) => (activity.workItemId === 'ORD-000101-01' && activity.activity === 'COOKING'
                    ? { ...activity, resourceId: 'oven-9' }
                    : activity))
            });

            const [change] = revised.changesFrom([old]);

            assert.equal(change.workItemId, 'ORD-000101-01');
            assert.equal(change.change, 'REASSIGNED');
            assert.equal(change.old.planId, old.id);
            assert.equal(change.new.planId, revised.id);
            assert.notEqual(change.old.ovenResourceId, 'oven-9');
            assert.equal(change.new.ovenResourceId, 'oven-9');
        });

        test('times are compared as absolute instants, so a later origin is a reschedule', () => {
            const old = active();
            const later = saved({ planOrigin: '2026-12-09T19:31:00+00:00' });

            const changes = later.changesFrom([old]);

            assert.equal(changes.length, old.workItemIds().length);
            assert.ok(changes.every((change) => change.change === 'RESCHEDULED'));
            assert.equal(new Date(changes[0].new.startsAt) - new Date(changes[0].old.startsAt), 60000);
        });

        test('pizzas only in the new plan are added, only in the old plan removed', () => {
            const old = active({ activities: activitiesWith((a) => a).filter((a) => a.workItemId !== 'ORD-000103-01') });
            const revised = saved({ activities: activitiesWith((a) => a).filter((a) => a.workItemId !== 'ORD-000101-01') });

            const byPizza = Object.fromEntries(revised.changesFrom([old]).map((change) => [change.workItemId, change]));

            assert.equal(byPizza['ORD-000103-01'].change, 'ADDED');
            assert.equal(byPizza['ORD-000103-01'].old, null);
            assert.equal(byPizza['ORD-000101-01'].change, 'REMOVED');
            assert.equal(byPizza['ORD-000101-01'].new, null);
        });
    });

    describe('confirmationRefusal', () => {
        test('the confirmed plans must be the ones that would be superseded', () => {
            const plan = saved();

            assert.equal(plan.confirmationRefusal({ replacedPlanIds: ['PLN-a', 'PLN-b'], supersedes: ['PLN-b', 'PLN-a'] }), null);
            assert.equal(plan.confirmationRefusal({ replacedPlanIds: ['PLN-a', 'PLN-b'], supersedes: ['PLN-a'] }).code, 'SUPERSESSION_NOT_CONFIRMED');
            assert.equal(plan.confirmationRefusal({ replacedPlanIds: ['PLN-a'], supersedes: undefined }).code, 'SUPERSESSION_NOT_CONFIRMED');
        });

        test('nothing to supersede needs no confirmation, but a stale confirmation is refused', () => {
            const plan = saved();

            assert.equal(plan.confirmationRefusal({ replacedPlanIds: [], supersedes: undefined }), null);
            assert.equal(plan.confirmationRefusal({ replacedPlanIds: [], supersedes: [] }), null);
            assert.equal(plan.confirmationRefusal({ replacedPlanIds: [], supersedes: ['PLN-a'] }).code, 'SUPERSESSION_NOT_CONFIRMED');
        });
    });

    describe('activation with amendment', () => {
        test('superseding plans requires a reason', () => {
            assert.throws(() => saved().activate({ actor: 'manager-2', now: NOW, replacedPlanIds: ['PLN-a'] }), DomainValidationError);
            assert.throws(() => saved().activate({ actor: 'manager-2', now: NOW, replacedPlanIds: ['PLN-a'], reason: '  ' }), DomainValidationError);
        });

        test('records author, time, reason, superseded plans and old/new values', () => {
            const old = active();
            const revised = saved({ planOrigin: '2026-12-09T19:31:00+00:00' });
            const changes = revised.changesFrom([old]);

            revised.activate({ actor: 'manager-2', now: NOW, replacedPlanIds: [old.id], reason: ' Forno 2 avariado ', changes });

            const json = revised.toJSON();
            assert.equal(json.activatedBy, 'manager-2');
            assert.deepEqual(json.activatedAt, NOW);
            assert.deepEqual(json.amendment, { reason: 'Forno 2 avariado', supersedes: [old.id], changes });
        });

        test('a first activation records no amendment', () => {
            assert.equal(active().amendment, null);
        });

        test('the recorded amendment cannot be changed through the plan', () => {
            const old = active();
            const revised = saved();
            revised.activate({ actor: 'manager-2', now: NOW, replacedPlanIds: [old.id], reason: 'Nova encomenda' });

            revised.amendment.reason = 'outro';

            assert.equal(revised.amendment.reason, 'Nova encomenda');
        });
    });
});
