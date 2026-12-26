'use strict';

const { compareCodeUnits } = require('../shared/text');

const DomainValidationError = require('../errors/DomainValidationError');
const { isOpaqueId, isOrderNumber } = require('../shared/identity');
const ClientReference = require('./ClientReference');
const Fulfilment = require('./Fulfilment');
const OrderItem = require('./OrderItem');
const serviceGroup = require('./serviceGroup');

const STATUSES = Object.freeze({
    CONFIRMED: 'CONFIRMED',
    IN_PREPARATION: 'IN_PREPARATION',
    READY: 'READY'
});

// Limits what one public submission can reserve.
const MAX_PIZZAS_PER_ORDER = 20;

const SUBMISSION_KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/;

function toDate(value, message) {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new DomainValidationError(message);
    }

    return date;
}

// Client scope, Idempotency-Key and request fingerprint of the accepted submission.
function submissionRecord({ scope, key, fingerprint } = {}) {
    if (typeof scope !== 'string' || !scope.trim()) {
        throw new DomainValidationError('O âmbito da submissão é obrigatório.');
    }

    if (typeof key !== 'string' || !SUBMISSION_KEY_PATTERN.test(key)) {
        throw new DomainValidationError(
            'A chave de idempotência tem de ter entre 8 e 128 letras, dígitos, "-" ou "_".'
        );
    }

    if (typeof fingerprint !== 'string' || !FINGERPRINT_PATTERN.test(fingerprint)) {
        throw new DomainValidationError('A impressão digital da submissão é inválida.');
    }

    return Object.freeze({ scope, key, fingerprint });
}

// Created only when a client submission is accepted (no server-side draft).
// CONFIRMED -> IN_PREPARATION -> READY. Pizzas are separate PizzaWorkItems.
class Order {
    #id;
    #orderNumber;
    #client;
    #fulfilment;
    #items;
    #status;
    #confirmedAt;
    #readyAt;
    #submission;
    #version;

    static confirm({ id, orderNumber, client, fulfilment, items, submission, confirmedAt }) {
        return new Order({
            id,
            orderNumber,
            client,
            fulfilment,
            items,
            submission,
            confirmedAt,
            status: STATUSES.CONFIRMED,
            readyAt: null,
            version: 0
        });
    }

    constructor({
        id,
        orderNumber,
        client,
        fulfilment,
        items,
        status,
        confirmedAt,
        readyAt = null,
        submission,
        version = 0
    } = {}) {
        if (!isOpaqueId(id)) {
            throw new DomainValidationError('O identificador da encomenda é inválido.');
        }

        if (!isOrderNumber(orderNumber)) {
            throw new DomainValidationError('O número da encomenda é inválido (ex.: ORD-000123).');
        }

        if (!Object.values(STATUSES).includes(status)) {
            throw new DomainValidationError(
                `O estado da encomenda tem de ser um de: ${Object.values(STATUSES).join(', ')}.`
            );
        }

        if (!Array.isArray(items) || items.length === 0) {
            throw new DomainValidationError('Uma encomenda tem de ter pelo menos uma pizza.');
        }

        const orderItems = items.map((item, index) => (
            item instanceof OrderItem ? item : new OrderItem({ lineNo: index + 1, ...item })
        ));

        orderItems.forEach((item, index) => {
            if (item.lineNo !== index + 1) {
                throw new DomainValidationError('As linhas da encomenda têm de estar numeradas de 1 a n.');
            }
        });

        const pizzaCount = orderItems.reduce((total, item) => total + item.quantity, 0);

        if (pizzaCount > MAX_PIZZAS_PER_ORDER) {
            throw new DomainValidationError(
                `Uma encomenda pode ter no máximo ${MAX_PIZZAS_PER_ORDER} pizzas.`
            );
        }

        if (!Number.isSafeInteger(version) || version < 0) {
            throw new DomainValidationError('A versão da encomenda tem de ser um inteiro não negativo.');
        }

        this.#id = id;
        this.#orderNumber = orderNumber;
        this.#client = client instanceof ClientReference ? client : new ClientReference(client);
        this.#fulfilment = fulfilment instanceof Fulfilment ? fulfilment : new Fulfilment(fulfilment);
        this.#items = Object.freeze(orderItems);
        this.#status = status;
        this.#confirmedAt = toDate(confirmedAt, 'A data de confirmação da encomenda é inválida.');
        this.#readyAt = readyAt === null ? null : toDate(readyAt, 'A data em que a encomenda ficou pronta é inválida.');
        this.#submission = submissionRecord(submission);
        this.#version = version;

        if ((status === STATUSES.READY) !== (this.#readyAt !== null)) {
            throw new DomainValidationError('Só uma encomenda pronta tem a data em que ficou pronta.');
        }
    }

    get id() {
        return this.#id;
    }

    get orderNumber() {
        return this.#orderNumber;
    }

    get serviceGroupId() {
        return serviceGroup.ofOrder(this.#orderNumber);
    }

    get client() {
        return this.#client;
    }

    get fulfilment() {
        return this.#fulfilment;
    }

    get markerCode() {
        return this.#fulfilment.markerCode;
    }

    get items() {
        return this.#items;
    }

    get pizzaCount() {
        return this.#items.reduce((total, item) => total + item.quantity, 0);
    }

    get totalPrice() {
        return this.#items.reduce((total, item) => total + Math.round(item.lineTotal * 100), 0) / 100;
    }

    get allergenCodes() {
        return [...new Set(this.#items.flatMap(item => item.pizza.allergenCodes))].sort(compareCodeUnits);
    }

    get status() {
        return this.#status;
    }

    get confirmedAt() {
        return new Date(this.#confirmedAt);
    }

    get readyAt() {
        return this.#readyAt === null ? null : new Date(this.#readyAt);
    }

    get submission() {
        return this.#submission;
    }

    get version() {
        return this.#version;
    }

    isSubmissionOf(fingerprint) {
        return this.#submission.fingerprint === fingerprint;
    }

    // Returns whether the status changed: only the first started pizza moves it.
    startPreparation() {
        if (this.#status === STATUSES.CONFIRMED) {
            this.#status = STATUSES.IN_PREPARATION;
            return true;
        }

        if (this.#status === STATUSES.READY) {
            throw new DomainValidationError('Uma encomenda pronta não volta a entrar em preparação.');
        }

        return false;
    }

    // The caller ensures every pizza of the order is completed.
    markReady(now) {
        if (this.#status === STATUSES.READY) {
            throw new DomainValidationError('A encomenda já está pronta.');
        }

        this.#status = STATUSES.READY;
        this.#readyAt = toDate(now, 'A data em que a encomenda ficou pronta é inválida.');
    }

    toState() {
        return {
            orderNumber: this.#orderNumber,
            serviceGroupId: this.serviceGroupId,
            client: this.#client.toJSON(),
            fulfilment: this.#fulfilment.toJSON(),
            items: this.#items.map(item => item.toJSON()),
            pizzaCount: this.pizzaCount,
            totalPrice: this.totalPrice,
            allergenCodes: this.allergenCodes,
            status: this.#status,
            confirmedAt: this.confirmedAt,
            readyAt: this.readyAt,
            submission: { ...this.#submission }
        };
    }

    // Leaves out the guest token hash and the submission fingerprint.
    toJSON() {
        const { client, submission, ...state } = this.toState();

        return {
            id: this.#id,
            ...state,
            client: { kind: client.kind, customerNumber: client.customerNumber }
        };
    }
}

Order.STATUSES = STATUSES;
Order.MAX_PIZZAS_PER_ORDER = MAX_PIZZAS_PER_ORDER;

module.exports = Order;
