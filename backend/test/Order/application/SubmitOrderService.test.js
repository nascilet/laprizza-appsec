'use strict';

const { describe, test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const ConflictError = require('../../../src/application/errors/ConflictError');
const ValidationError = require('../../../src/application/errors/ValidationError');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const SubmitOrderService = require('../../../src/application/order/SubmitOrderService');
const QuoteOrderService = require('../../../src/application/order/QuoteOrderService');
const OrderedPizzaSnapshot = require('../../../src/domain/order/OrderedPizzaSnapshot');
const { matchesOrderAccessToken } = require('../../../src/application/order/orderAccessToken');
const { orderNumber } = require('../../../src/domain/shared/identity');
const { FakeTransactionManager } = require('../../helpers/ports');

const ACCOUNT = { kind: 'ACCOUNT', customerNumber: 'CUS-000001', userId: 'user-1' };
const GUEST = { kind: 'GUEST' };

const SNAPSHOT = new OrderedPizzaSnapshot({
    kind: 'PREDEFINED',
    sourceProductId: 'margherita',
    name: 'Margherita',
    pizzaSizeCode: 'MEDIUM',
    sizeName: 'Medium',
    doughUnits: 3,
    components: [
        { productId: 'dough', name: 'Dough', pizzaComponentTypeCode: 'BASE_DOUGH', stockUnitsConsumed: 3, unitPrice: 5.5 }
    ]
});

class FakeAssembler {
    constructor() {
        this.calls = 0;
    }

    async assemble(items) {
        this.calls += 1;
        return items.map((item, index) => ({ lineNo: index + 1, quantity: item.quantity, pizza: SNAPSHOT }));
    }
}

class FakeOrderRepository {
    constructor() {
        this.orders = [];
    }

    async insert(order) {
        this.orders.push(order);
        return order;
    }

    async findBySubmission(scope, key) {
        return this.orders.find(order => order.submission.scope === scope && order.submission.key === key) ?? null;
    }
}

class FakeWorkItemRepository {
    constructor() {
        this.items = [];
    }

    async insertMany(items) {
        this.items.push(...items);
        return items;
    }

    async findByOrderId(orderId) {
        return this.items.filter(item => item.orderId === orderId);
    }
}

class FakeMarkerRepository {
    constructor() {
        this.assignments = [];
    }

    async create(assignment) {
        if (this.assignments.some(other => other.isActive && other.markerCode === assignment.markerCode)) {
            throw new ConflictError('in use', 'MARKER_IN_USE');
        }

        this.assignments.push(assignment);
        return assignment;
    }
}

function setup() {
    let orders = 0;
    let sequence = 0;
    let ids = 0;

    const ports = {
        orderSnapshotAssembler: new FakeAssembler(),
        orderRepository: new FakeOrderRepository(),
        pizzaWorkItemRepository: new FakeWorkItemRepository(),
        deliveryMarkerAssignmentRepository: new FakeMarkerRepository(),
        orderNumberGenerator: { nextOrderNumber: async () => orderNumber(++orders) },
        sequenceGenerator: {
            reserveRange: async (name, count) => {
                assert.equal(name, 'pizzaAcceptance');
                const first = sequence + 1;
                sequence += count;
                return first;
            }
        },
        idGenerator: { nextId: () => `id-${++ids}` },
        transactionManager: new FakeTransactionManager()
    };

    return { ports, service: new SubmitOrderService(ports) };
}

const request = (overrides = {}) => ({
    items: [{ kind: 'PREDEFINED', productId: 'margherita', pizzaSizeCode: 'MEDIUM', quantity: 2 }],
    fulfilment: { type: 'TABLE', markerCode: 'M07' },
    idempotencyKey: '0b7c3c1e-5a43-4a51-9c39-3a7d2d5e1f00',
    ...overrides
});

describe('BCK12 - SubmitOrderService', () => {
    let ports;
    let service;

    beforeEach(() => {
        ({ ports, service } = setup());
    });

    test('confirms the order, reserves the marker and enqueues one work item per pizza (AC2, AC4, AC6)', async () => {
        const result = await service.execute(request(), { client: ACCOUNT });

        assert.equal(result.created, true);
        assert.equal(result.accessToken, null);
        assert.equal(result.order.status, 'CONFIRMED');
        assert.equal(result.order.client.customerNumber, 'CUS-000001');
        assert.ok(result.order.confirmedAt instanceof Date);
        assert.equal(ports.deliveryMarkerAssignmentRepository.assignments.length, 1);
        assert.equal(ports.deliveryMarkerAssignmentRepository.assignments[0].orderId, result.order.id);
        assert.deepEqual(result.workItems.map(item => item.id), ['ORD-000001-01', 'ORD-000001-02']);
        assert.deepEqual(result.workItems.map(item => item.acceptanceSequence), [1, 2]);
        assert.equal(ports.transactionManager.transactions, 1);
    });

    test('a retry returns the same order with the same confirmation time and creates nothing (AC2, AC4, AC7)', async () => {
        const first = await service.execute(request(), { client: ACCOUNT });
        const retry = await service.execute(request(), { client: ACCOUNT });

        assert.equal(retry.created, false);
        assert.equal(retry.order.id, first.order.id);
        assert.equal(retry.order.confirmedAt.getTime(), first.order.confirmedAt.getTime());
        assert.equal(ports.orderRepository.orders.length, 1);
        assert.equal(ports.deliveryMarkerAssignmentRepository.assignments.length, 1);
        assert.equal(ports.pizzaWorkItemRepository.items.length, 2);
        assert.equal(retry.workItems.length, 2);
        assert.equal(ports.orderSnapshotAssembler.calls, 1);
    });

    test('rejects a reused Idempotency-Key with a different order', async () => {
        await service.execute(request(), { client: ACCOUNT });

        await assert.rejects(
            service.execute(request({ fulfilment: { type: 'TABLE', markerCode: 'M08' } }), { client: ACCOUNT }),
            error => error instanceof ConflictError && error.code === 'IDEMPOTENCY_KEY_REUSED'
        );
    });

    test('the same key from another account is another submission', async () => {
        await service.execute(request({ fulfilment: { type: 'NON_TABLE' } }), { client: ACCOUNT });
        const other = await service.execute(
            request({ fulfilment: { type: 'NON_TABLE' } }),
            { client: { kind: 'ACCOUNT', customerNumber: 'CUS-000002', userId: 'user-2' } }
        );

        assert.equal(other.created, true);
        assert.equal(ports.orderRepository.orders.length, 2);
    });

    test('a marker of an incomplete order cannot be used by another order (AC4)', async () => {
        await service.execute(request(), { client: ACCOUNT });

        await assert.rejects(
            service.execute(request({ idempotencyKey: 'another-key-0001' }), { client: GUEST }),
            error => error instanceof ConflictError && error.code === 'MARKER_IN_USE'
        );
    });

    test('a guest gets an order-specific access token once; only its hash is stored (AA08)', async () => {
        const result = await service.execute(request(), { client: GUEST });

        assert.equal(typeof result.accessToken, 'string');
        assert.ok(result.accessToken.length >= 40);
        assert.equal(result.order.client.kind, 'GUEST');
        assert.ok(matchesOrderAccessToken(result.accessToken, result.order.client.accessTokenHash));
        assert.ok(!JSON.stringify(result.order).includes(result.accessToken));

        const retry = await service.execute(request(), { client: GUEST });
        assert.equal(retry.created, false);
        assert.equal(retry.accessToken, null);
    });

    test('a non-table order uses its own group and reserves no marker (AC5)', async () => {
        const result = await service.execute(request({ fulfilment: { type: 'NON_TABLE' } }), { client: ACCOUNT });

        assert.equal(result.order.markerCode, null);
        assert.equal(result.order.serviceGroupId, result.order.orderNumber);
        assert.equal(ports.deliveryMarkerAssignmentRepository.assignments.length, 0);
        assert.ok(result.workItems.every(item => item.markerCode === null));
    });

    test('acceptance sequences keep increasing across orders (AC7)', async () => {
        const first = await service.execute(request({ fulfilment: { type: 'NON_TABLE' } }), { client: ACCOUNT });
        const second = await service.execute(
            request({ fulfilment: { type: 'NON_TABLE' }, idempotencyKey: 'second-key-0001' }),
            { client: ACCOUNT }
        );

        assert.deepEqual(
            [...first.workItems, ...second.workItems].map(item => item.acceptanceSequence),
            [1, 2, 3, 4]
        );
    });

    test('rejects malformed markers and missing Idempotency-Keys before any write (AC3)', async () => {
        await assert.rejects(
            service.execute(request({ fulfilment: { type: 'TABLE', markerCode: 'M00' } }), { client: ACCOUNT }),
            DomainValidationError
        );
        await assert.rejects(
            service.execute(request({ idempotencyKey: undefined }), { client: ACCOUNT }),
            error => error instanceof ValidationError && error.details[0].code === 'IDEMPOTENCY_KEY_INVALID'
        );
        assert.equal(ports.orderRepository.orders.length, 0);
        assert.equal(ports.transactionManager.transactions, 0);
    });
});

describe('BCK12 - QuoteOrderService', () => {
    test('prices the draft without storing or reserving anything (AC2)', async () => {
        const { ports } = setup();
        const quote = await new QuoteOrderService(ports).execute(request());

        assert.equal(quote.totalPrice, 11);
        assert.equal(quote.pizzaCount, 2);
        assert.deepEqual(quote.fulfilment, { type: 'TABLE', markerCode: 'M07' });
        assert.equal(ports.orderRepository.orders.length, 0);
        assert.equal(ports.deliveryMarkerAssignmentRepository.assignments.length, 0);
        assert.equal(ports.pizzaWorkItemRepository.items.length, 0);
    });
});
