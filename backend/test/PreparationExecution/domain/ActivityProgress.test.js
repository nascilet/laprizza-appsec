'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const PreparationExecution = require('../../../src/domain/preparationExecution/PreparationExecution');

const UUID = '0b6c8f1e-6f0e-4a35-9b51-3d1f8d2b7c10';
const RESOURCES = [
    { id: 'employee-1', type: 'ASSEMBLY_EMPLOYEE', capacity: 1 },
    { id: 'employee-2', type: 'ASSEMBLY_EMPLOYEE', capacity: 1 },
    { id: 'oven-1', type: 'OVEN', capacity: 3 },
    { id: 'oven-2', type: 'OVEN', capacity: 2 }
];
const PLANNED = {
    ASSEMBLY: { resourceId: 'employee-1', ovenSlot: null, startsAt: '2026-12-20T19:30:00.000Z', endsAt: '2026-12-20T19:31:00.000Z', durationS: 60 },
    COOKING: { resourceId: 'oven-1', ovenSlot: 2, startsAt: '2026-12-20T19:31:00.000Z', endsAt: '2026-12-20T19:33:00.000Z', durationS: 120 }
};
const at = (time) => new Date(`2026-12-20T${time}.000Z`);

function started(assemblyResourceId = 'employee-1', reason = null) {
    return PreparationExecution.start({
        id: PreparationExecution.idFrom(UUID),
        workItem: { id: 'ORD-000101-01', orderId: 'order-1', orderNumber: 'ORD-000101' },
        plan: { id: 'PLN-1', version: 2, kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 3 } },
        allocation: { assemblyResourceId: 'employee-1', ovenResourceId: 'oven-1', ovenSlot: 2, startsAt: PLANNED.ASSEMBLY.startsAt },
        resources: RESOURCES,
        actual: { assemblyResourceId },
        reason,
        actor: 'user-7',
        now: at('19:30:30')
    });
}

let operation = 0;

function record(execution, activity, type, overrides = {}) {
    operation += 1;

    return execution.recordActivityEvent({
        operationId: `op-${operation}`,
        activity,
        type,
        actor: 'user-8',
        resources: RESOURCES,
        planned: type === 'START' ? PLANNED[activity] : null,
        now: at('19:40:00'),
        ...overrides
    });
}

function rejectsWith(code) {
    return (error) => {
        assert.ok(error instanceof DomainValidationError);
        assert.ok(error.details?.some((detail) => detail.code === code), JSON.stringify(error.details));
        return true;
    };
}

describe('BCK17 - activity progress of a preparation execution', () => {
    test('a new execution has both activities pending and no events', () => {
        const execution = started().toJSON();

        assert.equal(execution.activities.ASSEMBLY.status, 'PENDING');
        assert.equal(execution.activities.COOKING.status, 'PENDING');
        assert.deepEqual(execution.events, []);
    });

    test('AC1: records start and end, resource, status and actor of each activity', () => {
        const execution = started();

        record(execution, 'ASSEMBLY', 'START', { occurredAt: at('19:31:00') });
        record(execution, 'ASSEMBLY', 'COMPLETE', { occurredAt: at('19:32:30') });
        record(execution, 'COOKING', 'START', { occurredAt: at('19:32:40') });
        record(execution, 'COOKING', 'COMPLETE', { occurredAt: at('19:34:40') });

        const { ASSEMBLY, COOKING } = execution.toJSON().activities;
        assert.equal(ASSEMBLY.status, 'COMPLETED');
        assert.equal(ASSEMBLY.resourceId, 'employee-1');
        assert.equal(ASSEMBLY.startedBy, 'user-8');
        assert.equal(ASSEMBLY.completedBy, 'user-8');
        assert.equal(ASSEMBLY.startedAt.toISOString(), '2026-12-20T19:31:00.000Z');
        assert.equal(ASSEMBLY.endedAt.toISOString(), '2026-12-20T19:32:30.000Z');
        assert.equal(COOKING.status, 'COMPLETED');
        assert.equal(COOKING.resourceId, 'oven-1');
        assert.equal(COOKING.ovenSlot, 2);
    });

    test('AC1: cooking depends on the end of assembly', () => {
        const execution = started();

        assert.deepEqual(execution.activityEventRefusal({ activity: 'COOKING', type: 'START' }).code, 'DEPENDENCY_NOT_MET');
        record(execution, 'ASSEMBLY', 'START');
        assert.deepEqual(execution.activityEventRefusal({ activity: 'COOKING', type: 'START' }).code, 'DEPENDENCY_NOT_MET');
    });

    test('AC2: an activity starts once and ends once, and cannot end before it starts', () => {
        const execution = started();

        assert.equal(execution.activityEventRefusal({ activity: 'ASSEMBLY', type: 'COMPLETE' }).code, 'INVALID_TRANSITION');
        record(execution, 'ASSEMBLY', 'START');
        assert.equal(execution.activityEventRefusal({ activity: 'ASSEMBLY', type: 'START' }).code, 'INVALID_TRANSITION');
        record(execution, 'ASSEMBLY', 'COMPLETE');
        assert.equal(execution.activityEventRefusal({ activity: 'ASSEMBLY', type: 'COMPLETE' }).code, 'INVALID_TRANSITION');
    });

    test('AC1: chronology is validated', () => {
        const execution = started();

        assert.throws(() => record(execution, 'ASSEMBLY', 'START', { occurredAt: at('19:30:00') }), rejectsWith('CHRONOLOGY_INVALID'));
        assert.throws(() => record(execution, 'ASSEMBLY', 'START', { occurredAt: at('19:45:00') }), rejectsWith('CHRONOLOGY_INVALID'));

        record(execution, 'ASSEMBLY', 'START', { occurredAt: at('19:31:00') });
        assert.throws(() => record(execution, 'ASSEMBLY', 'COMPLETE', { occurredAt: at('19:30:50') }), rejectsWith('CHRONOLOGY_INVALID'));

        record(execution, 'ASSEMBLY', 'COMPLETE', { occurredAt: at('19:32:00') });
        assert.throws(() => record(execution, 'COOKING', 'START', { occurredAt: at('19:31:59') }), rejectsWith('CHRONOLOGY_INVALID'));
    });

    test('AC2: each event is linked to its execution and operation', () => {
        const execution = started();

        record(execution, 'ASSEMBLY', 'START', { operationId: 'op-a', source: 'VIEWER' });

        const [event] = execution.toJSON().events;
        assert.equal(event.operationId, 'op-a');
        assert.equal(event.executionId, `EXE-${UUID}`);
        assert.equal(event.activity, 'ASSEMBLY');
        assert.equal(event.type, 'START');
        assert.equal(event.source, 'VIEWER');
        assert.equal(event.requestKey, undefined, 'the request key is not exposed');
        assert.throws(() => record(execution, 'ASSEMBLY', 'COMPLETE', { operationId: 'op-a' }), DomainValidationError);
    });

    test('AC3: delays and planned-versus-actual differences are recorded', () => {
        const execution = started();

        record(execution, 'ASSEMBLY', 'START', { occurredAt: at('19:31:00') });
        record(execution, 'ASSEMBLY', 'COMPLETE', { occurredAt: at('19:32:30') });

        const assembly = execution.toJSON().activities.ASSEMBLY;
        assert.deepEqual(assembly.planned, PLANNED.ASSEMBLY);
        assert.equal(assembly.startDelaySeconds, 60);
        assert.equal(assembly.endDelaySeconds, 90);
        assert.equal(assembly.actualDurationSeconds, 90);
        assert.equal(assembly.durationDifferenceSeconds, 30);
        assert.deepEqual(assembly.departures, []);
    });

    test('AC3: another resource than the plan needs a reason, unless explained when the execution started', () => {
        const execution = started();

        assert.throws(() => record(execution, 'ASSEMBLY', 'START', { resourceId: 'employee-2' }), rejectsWith('DEPARTURE_REASON_REQUIRED'));
        record(execution, 'ASSEMBLY', 'START', { resourceId: 'employee-2', reason: 'Employee 1 is on a break' });

        const assembly = execution.toJSON().activities.ASSEMBLY;
        assert.deepEqual(assembly.departures, [{ field: 'resourceId', planned: 'employee-1', actual: 'employee-2' }]);
        assert.equal(assembly.departureReason, 'Employee 1 is on a break');

        const explainedAtStart = started('employee-2', 'Employee 1 is on a break');
        record(explainedAtStart, 'ASSEMBLY', 'START');
        assert.equal(explainedAtStart.toJSON().activities.ASSEMBLY.resourceId, 'employee-2');
        assert.equal(explainedAtStart.toJSON().activities.ASSEMBLY.departureReason, 'Employee 1 is on a break');
    });

    test('AC1: the resource must be of the right type in the kitchen of the plan', () => {
        const execution = started();

        assert.throws(() => record(execution, 'ASSEMBLY', 'START', { resourceId: 'oven-1', reason: 'x' }), rejectsWith('RESOURCE_INVALID'));
        assert.throws(() => record(execution, 'ASSEMBLY', 'START', { ovenSlot: 1 }), rejectsWith('RESOURCE_INVALID'));

        record(execution, 'ASSEMBLY', 'START');
        record(execution, 'ASSEMBLY', 'COMPLETE');
        assert.throws(() => record(execution, 'COOKING', 'START', { resourceId: 'oven-2', ovenSlot: 3, reason: 'x' }), rejectsWith('RESOURCE_INVALID'));
    });

    test('AC2: a repeated request has the same key; a different one does not', () => {
        const key = PreparationExecution.requestKey({ activity: 'ASSEMBLY', type: 'START', reason: ' x ' });

        assert.equal(PreparationExecution.requestKey({ activity: 'ASSEMBLY', type: 'START', reason: 'x' }), key);
        assert.notEqual(PreparationExecution.requestKey({ activity: 'ASSEMBLY', type: 'COMPLETE' }), key);
    });
});