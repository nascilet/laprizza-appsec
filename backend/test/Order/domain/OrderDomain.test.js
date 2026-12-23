'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const DeliveryMarker = require('../../../src/domain/order/DeliveryMarker');
const DeliveryMarkerAssignment = require('../../../src/domain/order/DeliveryMarkerAssignment');
const Fulfilment = require('../../../src/domain/order/Fulfilment');
const ClientReference = require('../../../src/domain/order/ClientReference');
const Order = require('../../../src/domain/order/Order');
const OrderedPizzaSnapshot = require('../../../src/domain/order/OrderedPizzaSnapshot');
const PizzaWorkItem = require('../../../src/domain/order/PizzaWorkItem');
const serviceGroup = require('../../../src/domain/order/serviceGroup');
const { orderNumber } = require('../../../src/domain/shared/identity');

const HASH = 'a'.repeat(64);

function pizza(overrides = {}) {
    return {
        kind: 'PREDEFINED',
        sourceProductId: 'margherita',
        name: 'Margherita',
        pizzaSizeCode: 'MEDIUM',
        sizeName: 'Medium',
        doughUnits: 3,
        components: [
            { productId: 'dough', name: 'Traditional Dough', pizzaComponentTypeCode: 'BASE_DOUGH', stockUnitsConsumed: 3, isAggregate: true, unitPrice: 5.5, allergenCodes: ['GLUTEN'] },
            { productId: 'sauce', name: 'Tomato Sauce', pizzaComponentTypeCode: 'BASE_SAUCE', stockUnitsConsumed: 3, isAggregate: true, unitPrice: 0.75 },
            { productId: 'mozzarella', name: 'Mozzarella', pizzaComponentTypeCode: 'CHEESE', stockUnitsConsumed: 120, unitPrice: 1.5, allergenCodes: ['MILK'] }
        ],
        ...overrides
    };
}

function order(overrides = {}) {
    return Order.confirm({
        id: 'order-1',
        orderNumber: 'ORD-000001',
        client: ClientReference.account({ customerNumber: 'CUS-000001', userId: 'user-1' }),
        fulfilment: Fulfilment.table('M07'),
        items: [{ lineNo: 1, quantity: 2, pizza: pizza() }, { lineNo: 2, quantity: 1, pizza: pizza({ name: 'Other' }) }],
        submission: { scope: 'ACCOUNT:CUS-000001', key: 'key-12345678', fingerprint: 'b'.repeat(64) },
        confirmedAt: new Date('2026-12-08T12:00:00Z'),
        ...overrides
    });
}

describe('BCK12 - DeliveryMarker (AC3)', () => {
    for (const code of ['M01', 'M07', 'M10', 'M99', ' M42 ']) {
        test(`accepts ${JSON.stringify(code)}`, () => {
            assert.equal(new DeliveryMarker(code).code, code.trim());
        });
    }

    for (const code of ['M00', 'm07', 'M7', 'M100', 'M 07', ' M07 x', 'N07', '07', '', null, 7]) {
        test(`rejects ${JSON.stringify(code)}`, () => {
            assert.throws(() => new DeliveryMarker(code), error => {
                assert.ok(error instanceof DomainValidationError);
                assert.equal(error.details[0].code, 'MARKER_INVALID');
                return true;
            });
        });
    }

    test('a table fulfilment requires a marker and a non-table one forbids it', () => {
        assert.equal(Fulfilment.table('M07').markerCode, 'M07');
        assert.equal(Fulfilment.nonTable().markerCode, null);
        assert.throws(() => Fulfilment.table(null), DomainValidationError);
        assert.throws(() => new Fulfilment({ type: 'NON_TABLE', markerCode: 'M07' }), DomainValidationError);
        assert.throws(() => new Fulfilment({ type: 'DELIVERY' }), DomainValidationError);
    });
});

describe('BCK12 - OrderedPizzaSnapshot (AC1)', () => {
    test('is deeply frozen and derives price and allergens from its components', () => {
        const snapshot = new OrderedPizzaSnapshot(pizza());

        assert.equal(snapshot.unitPrice, 7.75);
        assert.deepEqual(snapshot.allergenCodes, ['GLUTEN', 'MILK']);
        assert.equal(snapshot.doughUnits, 3);
        assert.ok(Object.isFrozen(snapshot));
        assert.ok(Object.isFrozen(snapshot.components[0]));
        assert.throws(() => { snapshot.components[0].unitPrice = 0; }, TypeError);
    });

    test('requires positive dough units and no repeated components', () => {
        assert.throws(() => new OrderedPizzaSnapshot(pizza({ doughUnits: 0 })), error =>
            error.details[0].code === 'DOUGH_UNITS_MISSING');
        assert.throws(() => new OrderedPizzaSnapshot(pizza({ components: [pizza().components[0], pizza().components[0]] })),
            DomainValidationError);
        assert.throws(() => new OrderedPizzaSnapshot(pizza({ kind: 'DRINK' })), DomainValidationError);
    });
});

describe('BCK12 - Order aggregate (AC2, AC5)', () => {
    test('is born CONFIRMED with an immutable confirmation time and its own service group', () => {
        const confirmed = order();

        assert.equal(confirmed.status, 'CONFIRMED');
        assert.equal(confirmed.serviceGroupId, 'ORD-000001');
        assert.equal(confirmed.markerCode, 'M07');
        assert.equal(confirmed.pizzaCount, 3);
        assert.equal(confirmed.totalPrice, 23.25);

        const time = confirmed.confirmedAt;
        time.setFullYear(2000);
        assert.equal(confirmed.confirmedAt.toISOString(), '2026-12-08T12:00:00.000Z');
    });

    test('needs at least one pizza and at most the maximum per order', () => {
        assert.throws(() => order({ items: [] }), DomainValidationError);
        assert.throws(() => order({ items: [{ lineNo: 1, quantity: 21, pizza: pizza() }] }), DomainValidationError);
        assert.throws(
            () => order({ items: Array.from({ length: 3 }, (_, i) => ({ lineNo: i + 1, quantity: 7, pizza: pizza() })) }),
            DomainValidationError
        );
    });

    test('follows CONFIRMED -> IN_PREPARATION -> READY', () => {
        const confirmed = order();

        assert.equal(confirmed.startPreparation(), true);
        assert.equal(confirmed.startPreparation(), false);
        confirmed.markReady(new Date('2026-12-08T12:10:00Z'));
        assert.equal(confirmed.status, 'READY');
        assert.throws(() => confirmed.startPreparation(), DomainValidationError);
        assert.throws(() => confirmed.markReady(new Date()), DomainValidationError);
    });

    test('never exposes the guest token hash or the submission fingerprint', () => {
        const guest = order({ client: ClientReference.guest(HASH), fulfilment: Fulfilment.nonTable() });
        const json = JSON.stringify(guest);

        assert.ok(!json.includes(HASH));
        assert.ok(!json.includes('b'.repeat(64)));
        assert.equal(guest.toJSON().client.kind, 'GUEST');
    });

    test('a client reference never holds personal data beyond its identifiers', () => {
        assert.throws(() => new ClientReference({ kind: 'GUEST', accessTokenHash: 'not-a-hash' }), DomainValidationError);
        assert.throws(() => new ClientReference({ kind: 'ACCOUNT', customerNumber: 'x', userId: 'u' }), DomainValidationError);
        assert.deepEqual(Object.keys(ClientReference.guest(HASH).toJSON()).sort(),
            ['accessTokenHash', 'customerNumber', 'kind', 'userId']);
    });
});

describe('BCK12 - PizzaWorkItem (AC6, AC7)', () => {
    test('expands quantities into separately identifiable pizzas with consecutive sequences', () => {
        const items = PizzaWorkItem.fromOrder(order(), 41);

        assert.deepEqual(items.map(item => item.id), ['ORD-000001-01', 'ORD-000001-02', 'ORD-000001-03']);
        assert.deepEqual(items.map(item => [item.lineNo, item.unitIndex]), [[1, 1], [1, 2], [2, 1]]);
        assert.deepEqual(items.map(item => item.acceptanceSequence), [41, 42, 43]);
        assert.ok(items.every(item => item.orderId === 'order-1' && item.serviceGroupId === 'ORD-000001'));
        assert.ok(items.every(item => item.markerCode === 'M07' && item.status === 'PENDING'));
    });

    test('breaks confirmation-time ties with the acceptance sequence', () => {
        const at = new Date('2026-12-08T12:00:00Z');
        const [a] = PizzaWorkItem.fromOrder(order({ confirmedAt: at }), 5);
        const [b] = PizzaWorkItem.fromOrder(order({ id: 'order-2', orderNumber: 'ORD-000002', confirmedAt: at }), 2);

        assert.deepEqual([a, b].sort(PizzaWorkItem.compareArrival).map(item => item.id), ['ORD-000002-01', 'ORD-000001-01']);
    });

    test('follows PENDING -> IN_PROGRESS -> COMPLETED only', () => {
        const [item] = PizzaWorkItem.fromOrder(order(), 1);

        assert.throws(() => item.complete(new Date()), DomainValidationError);
        item.start(new Date());
        assert.throws(() => item.start(new Date()), DomainValidationError);
        item.complete(new Date());
        assert.equal(item.isCompleted, true);
    });
});

describe('BCK12 - service groups and marker assignments (AC4, AC5)', () => {
    test('order groups are order numbers and simulated groups are explicit', () => {
        assert.equal(serviceGroup.ofOrder(orderNumber(12)), 'ORD-000012');
        assert.equal(serviceGroup.synthetic('abc-1'), 'SIM-abc-1');
        assert.equal(serviceGroup.isSynthetic('SIM-abc-1'), true);
        assert.equal(serviceGroup.isSynthetic('ORD-000012'), false);
    });

    test('an assignment is released once, with a reason when released manually', () => {
        const assignment = DeliveryMarkerAssignment.assign({
            id: 'a-1', markerCode: 'M07', orderId: 'order-1', orderNumber: 'ORD-000001', assignedAt: new Date()
        });

        assert.throws(() => assignment.release({ now: new Date(), releasedBy: 'manager-1', reason: ' ' }), DomainValidationError);
        assignment.release({ now: new Date(), releasedBy: 'manager-1', reason: 'Mesa libertada' });
        assert.equal(assignment.status, 'RELEASED');
        assert.equal(assignment.releaseReason, 'Mesa libertada');
        assert.throws(() => assignment.release({ now: new Date() }), DomainValidationError);
    });
});
