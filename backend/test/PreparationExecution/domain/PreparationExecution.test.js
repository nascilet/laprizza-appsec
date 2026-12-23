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
const WORK_ITEM = { id: 'ORD-000101-01', orderId: 'order-1', orderNumber: 'ORD-000101' };
const PLAN = { id: 'PLN-1', version: 2, kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 3 } };
const ALLOCATION = {
    workItemId: 'ORD-000101-01',
    assemblyResourceId: 'employee-1',
    ovenResourceId: 'oven-1',
    ovenSlot: 2,
    startsAt: '2026-12-20T19:30:00.000Z'
};

function start(overrides = {}) {
    return PreparationExecution.start({
        id: PreparationExecution.idFrom(UUID),
        workItem: WORK_ITEM,
        plan: PLAN,
        allocation: ALLOCATION,
        resources: RESOURCES,
        actual: { assemblyResourceId: 'employee-1' },
        actor: 'user-7',
        now: new Date('2026-12-20T19:31:00.000Z'),
        ...overrides
    });
}

function rejectsWith(code) {
    return (error) => {
        assert.ok(error instanceof DomainValidationError);
        assert.ok(error.details.some((detail) => detail.code === code), JSON.stringify(error.details));
        return true;
    };
}

describe('BCK16 - PreparationExecution', () => {
    test('AC1: references the pizza and the Active plan version, with the start time and the user', () => {
        const execution = start();

        assert.equal(execution.id, `EXE-${UUID}`);
        assert.equal(execution.workItemId, 'ORD-000101-01');
        assert.equal(execution.orderNumber, 'ORD-000101');
        assert.deepEqual(execution.plan, { planId: 'PLN-1', version: 2, kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 3 } });
        assert.equal(execution.startedAt.toISOString(), '2026-12-20T19:31:00.000Z');
        assert.equal(execution.startedBy, 'user-7');
    });

    test('AC3: starts In Progress with the planned resources when nothing differs', () => {
        const execution = start();

        assert.equal(execution.status, 'IN_PROGRESS');
        assert.deepEqual(execution.actual, { assemblyResourceId: 'employee-1', ovenResourceId: 'oven-1', ovenSlot: 2 });
        assert.deepEqual(execution.departures, []);
        assert.equal(execution.departureReason, null);
        assert.equal(execution.startDelaySeconds, 60);
    });

    test('AC3: a different assembly employee is a departure that needs a reason', () => {
        assert.throws(() => start({ actual: { assemblyResourceId: 'employee-2' } }), rejectsWith('DEPARTURE_REASON_REQUIRED'));

        const execution = start({ actual: { assemblyResourceId: 'employee-2' }, reason: ' Employee 1 is on a break ' });

        assert.deepEqual(execution.departures, [{ field: 'assemblyResourceId', planned: 'employee-1', actual: 'employee-2' }]);
        assert.equal(execution.departureReason, 'Employee 1 is on a break');
    });

    test('AC3: a different oven or slot is a departure', () => {
        const execution = start({ actual: { assemblyResourceId: 'employee-1', ovenResourceId: 'oven-2', ovenSlot: 1 }, reason: 'Oven 1 is full' });

        assert.deepEqual(execution.departures.map((departure) => departure.field), ['ovenResourceId', 'ovenSlot']);
    });

    test('AC3: a blank reason does not explain a departure', () => {
        assert.throws(() => start({ actual: { assemblyResourceId: 'employee-2' }, reason: '   ' }), rejectsWith('DEPARTURE_REASON_REQUIRED'));
    });

    test('AC3: actual resources must exist in the active kitchen with the right type and slot', () => {
        assert.throws(() => start({ actual: { assemblyResourceId: 'employee-9' }, reason: 'x' }), rejectsWith('RESOURCE_INVALID'));
        assert.throws(() => start({ actual: { assemblyResourceId: 'oven-1' }, reason: 'x' }), rejectsWith('RESOURCE_INVALID'));
        assert.throws(() => start({ actual: { assemblyResourceId: 'employee-1', ovenResourceId: 'oven-2', ovenSlot: 3 }, reason: 'x' }), rejectsWith('RESOURCE_INVALID'));
    });

    test('a reason without departures is not kept', () => {
        assert.equal(start({ reason: 'nothing changed' }).departureReason, null);
    });

    test('rejects an invalid identifier', () => {
        assert.throws(() => start({ id: 'EXE-1' }), DomainValidationError);
    });
});