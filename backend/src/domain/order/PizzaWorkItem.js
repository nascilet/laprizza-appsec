'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { isOpaqueId, isOrderNumber } = require('../shared/identity');
const DeliveryMarker = require('./DeliveryMarker');
const OrderedPizzaSnapshot = require('./OrderedPizzaSnapshot');
const serviceGroup = require('./serviceGroup');

const STATUSES = Object.freeze({
    PENDING: 'PENDING',
    IN_PROGRESS: 'IN_PROGRESS',
    COMPLETED: 'COMPLETED'
});

const WORK_ITEM_ID_PATTERN = /^ORD-\d{6,}-\d{2,}$/;

function toDate(value, message) {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new DomainValidationError(message);
    }

    return date;
}

function positiveInteger(value, message) {
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new DomainValidationError(message);
    }

    return value;
}

// One ordered pizza in the preparation queue, e.g. "ORD-000123-02".
// PENDING -> IN_PROGRESS -> COMPLETED.
class PizzaWorkItem {
    #id;
    #orderId;
    #orderNumber;
    #lineNo;
    #unitIndex;
    #serviceGroupId;
    #markerCode;
    #pizza;
    #confirmedAt;
    #acceptanceSequence;
    #status;
    #startedAt;
    #completedAt;
    #version;

    static workItemId(orderNumber, position) {
        if (!isOrderNumber(orderNumber)) {
            throw new DomainValidationError('O número da encomenda é inválido.');
        }

        positiveInteger(position, 'A posição da pizza na encomenda tem de ser um inteiro positivo.');

        return `${orderNumber}-${String(position).padStart(2, '0')}`;
    }

    static fromOrder(order, firstSequence) {
        positiveInteger(firstSequence, 'A sequência de aceitação tem de ser um inteiro positivo.');

        const workItems = [];

        for (const item of order.items) {
            for (let unitIndex = 1; unitIndex <= item.quantity; unitIndex += 1) {
                const position = workItems.length + 1;

                workItems.push(new PizzaWorkItem({
                    id: PizzaWorkItem.workItemId(order.orderNumber, position),
                    orderId: order.id,
                    orderNumber: order.orderNumber,
                    lineNo: item.lineNo,
                    unitIndex,
                    serviceGroupId: order.serviceGroupId,
                    markerCode: order.markerCode,
                    pizza: item.pizza,
                    confirmedAt: order.confirmedAt,
                    acceptanceSequence: firstSequence + position - 1,
                    status: STATUSES.PENDING
                }));
            }
        }

        return workItems;
    }

    static compareArrival(a, b) {
        return (a.confirmedAt - b.confirmedAt) || (a.acceptanceSequence - b.acceptanceSequence);
    }

    constructor({
        id,
        orderId,
        orderNumber,
        lineNo,
        unitIndex,
        serviceGroupId,
        markerCode = null,
        pizza,
        confirmedAt,
        acceptanceSequence,
        status,
        startedAt = null,
        completedAt = null,
        version = 0
    } = {}) {
        if (typeof id !== 'string' || !WORK_ITEM_ID_PATTERN.test(id) || !id.startsWith(`${orderNumber}-`)) {
            throw new DomainValidationError('O identificador da pizza tem de ser <número da encomenda>-<nn>.');
        }

        if (!isOpaqueId(orderId)) {
            throw new DomainValidationError('A pizza tem de identificar a encomenda.');
        }

        if (!serviceGroup.isValid(serviceGroupId)) {
            throw new DomainValidationError('O grupo de serviço da pizza é inválido.');
        }

        if (!Object.values(STATUSES).includes(status)) {
            throw new DomainValidationError(
                `O estado da pizza tem de ser um de: ${Object.values(STATUSES).join(', ')}.`
            );
        }

        this.#id = id;
        this.#orderId = orderId;
        this.#orderNumber = orderNumber;
        this.#lineNo = positiveInteger(lineNo, 'O número da linha tem de ser um inteiro positivo.');
        this.#unitIndex = positiveInteger(unitIndex, 'O índice da pizza na linha tem de ser um inteiro positivo.');
        this.#serviceGroupId = serviceGroupId;
        this.#markerCode = markerCode === null ? null : new DeliveryMarker(markerCode).code;
        this.#pizza = pizza instanceof OrderedPizzaSnapshot ? pizza : new OrderedPizzaSnapshot(pizza);
        this.#confirmedAt = toDate(confirmedAt, 'A data de confirmação da pizza é inválida.');
        this.#acceptanceSequence = positiveInteger(
            acceptanceSequence,
            'A sequência de aceitação tem de ser um inteiro positivo.'
        );
        this.#status = status;
        this.#startedAt = startedAt === null ? null : toDate(startedAt, 'A data de início é inválida.');
        this.#completedAt = completedAt === null ? null : toDate(completedAt, 'A data de conclusão é inválida.');
        this.#version = version;
    }

    get id() {
        return this.#id;
    }

    get orderId() {
        return this.#orderId;
    }

    get orderNumber() {
        return this.#orderNumber;
    }

    get lineNo() {
        return this.#lineNo;
    }

    get unitIndex() {
        return this.#unitIndex;
    }

    get serviceGroupId() {
        return this.#serviceGroupId;
    }

    get markerCode() {
        return this.#markerCode;
    }

    get pizza() {
        return this.#pizza;
    }

    get confirmedAt() {
        return new Date(this.#confirmedAt);
    }

    get acceptanceSequence() {
        return this.#acceptanceSequence;
    }

    get status() {
        return this.#status;
    }

    get isCompleted() {
        return this.#status === STATUSES.COMPLETED;
    }

    get startedAt() {
        return this.#startedAt === null ? null : new Date(this.#startedAt);
    }

    get completedAt() {
        return this.#completedAt === null ? null : new Date(this.#completedAt);
    }

    get version() {
        return this.#version;
    }

    start(now) {
        if (this.#status !== STATUSES.PENDING) {
            throw new DomainValidationError(`A pizza ${this.#id} já foi iniciada.`);
        }

        this.#status = STATUSES.IN_PROGRESS;
        this.#startedAt = toDate(now, 'A data de início é inválida.');
    }

    complete(now) {
        if (this.#status !== STATUSES.IN_PROGRESS) {
            throw new DomainValidationError(`A pizza ${this.#id} não está em preparação.`);
        }

        this.#status = STATUSES.COMPLETED;
        this.#completedAt = toDate(now, 'A data de conclusão é inválida.');
    }

    toJSON() {
        return {
            id: this.#id,
            orderId: this.#orderId,
            orderNumber: this.#orderNumber,
            lineNo: this.#lineNo,
            unitIndex: this.#unitIndex,
            serviceGroupId: this.#serviceGroupId,
            markerCode: this.#markerCode,
            pizza: this.#pizza.toJSON(),
            confirmedAt: this.confirmedAt,
            acceptanceSequence: this.#acceptanceSequence,
            status: this.#status,
            startedAt: this.startedAt,
            completedAt: this.completedAt
        };
    }
}

PizzaWorkItem.STATUSES = STATUSES;

module.exports = PizzaWorkItem;
