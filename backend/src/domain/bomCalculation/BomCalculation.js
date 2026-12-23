const DomainValidationError = require('../errors/DomainValidationError');

const STATUS = Object.freeze({
    RUNNING: 'RUNNING',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED'
});

// SIMULATION: the orders are simulated; the result never changes stock.
// OPERATIONAL: the orders are actual orders being prepared; the stock they
// consume may be withdrawn, once, after an explicit confirmation.
const MODE = Object.freeze({
    SIMULATION: 'SIMULATION',
    OPERATIONAL: 'OPERATIONAL'
});

// The AI05 timeout is 30 s; a calculation still RUNNING after this time was
// interrupted (e.g. the server restarted).
const STALE_AFTER_MS = 5 * 60 * 1000;

function freezeDeep(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(freezeDeep);
        Object.freeze(value);
    }
    return value;
}

function copy(value) {
    return value === null || value === undefined
        ? null
        : freezeDeep(structuredClone(value));
}

function validOrders(orders) {
    return Array.isArray(orders) && orders.length > 0 && orders.every(order =>
        typeof order?.orderId === 'string' && order.orderId &&
        Array.isArray(order.items) && order.items.length > 0 &&
        order.items.every(item =>
            typeof item?.productId === 'string' &&
            typeof item.pizzaSizeCode === 'string' &&
            Number.isSafeInteger(item.quantity) && item.quantity > 0));
}

// AI01: one Bill of Materials calculation for pizza orders, using the actual
// catalogue (recipes, component size configurations, production modes) and
// stock. It keeps a copy of every input used, so later changes to the
// catalogue or stock never alter its meaning, and the planning service reads
// exactly these inputs (AI06). Calculating never changes stock; only an
// explicit confirmation of an OPERATIONAL calculation records the stock
// consumption, and only once.
class BomCalculation {
    #id;
    #mode;
    #orders;
    #inputs;
    #status;
    #result;
    #error;
    #requestedBy;
    #startedAt;
    #finishedAt;
    #consumption;

    static get STATUS() { return STATUS; }
    static get MODE() { return MODE; }
    static get STALE_AFTER_MS() { return STALE_AFTER_MS; }

    static start({ id, mode, orders, inputs, requestedBy = null, startedAt }) {
        return new BomCalculation({
            id, mode, orders, inputs, requestedBy, startedAt, status: STATUS.RUNNING
        });
    }

    constructor({
        id,
        mode,
        orders,
        inputs,
        status,
        result = null,
        error = null,
        requestedBy = null,
        startedAt,
        finishedAt = null,
        consumption = null
    }) {
        if (typeof id !== 'string' || !id) {
            throw new DomainValidationError('O identificador do cálculo é obrigatório.');
        }

        if (!Object.values(MODE).includes(mode)) {
            throw new DomainValidationError('Modo de cálculo inválido.');
        }

        if (!validOrders(orders)) {
            throw new DomainValidationError(
                'O cálculo tem de ter pelo menos uma encomenda com pizzas, tamanhos e quantidades positivas.'
            );
        }

        const orderIds = orders.map(order => order.orderId);
        if (new Set(orderIds).size !== orderIds.length) {
            throw new DomainValidationError('As encomendas de um cálculo têm identificadores únicos.');
        }

        if (!inputs?.stockSnapshot || !inputs.bom) {
            throw new DomainValidationError('O cálculo tem de registar o stock e a BOM utilizados.');
        }

        if (!Object.values(STATUS).includes(status)) {
            throw new DomainValidationError('Estado de cálculo inválido.');
        }

        if (!(startedAt instanceof Date)) {
            throw new DomainValidationError('A data de início do cálculo é obrigatória.');
        }

        this.#id = id;
        this.#mode = mode;
        this.#orders = copy(orders);
        this.#inputs = copy(inputs);
        this.#status = status;
        this.#result = copy(result);
        this.#error = copy(error);
        this.#requestedBy = requestedBy;
        this.#startedAt = startedAt;
        this.#finishedAt = finishedAt;
        this.#consumption = copy(consumption);
    }

    get id() { return this.#id; }
    get mode() { return this.#mode; }
    get orders() { return this.#orders; }
    get orderIds() { return this.#orders.map(order => order.orderId); }
    get inputs() { return this.#inputs; }
    get status() { return this.#status; }
    get result() { return this.#result; }
    get error() { return this.#error; }
    get requestedBy() { return this.#requestedBy; }
    get startedAt() { return this.#startedAt; }
    get finishedAt() { return this.#finishedAt; }
    get consumption() { return this.#consumption; }

    // Simulated orders make the calculation a simulation (domain 4.15).
    get simulated() {
        return this.#mode === MODE.SIMULATION;
    }

    #finish(status, date) {
        if (this.#status !== STATUS.RUNNING) {
            throw new DomainValidationError('O cálculo já terminou.');
        }

        this.#status = status;
        this.#finishedAt = date;
    }

    complete(result, date = new Date()) {
        this.#finish(STATUS.COMPLETED, date);
        this.#result = copy(result);
    }

    fail({ code, message, problems = null }, date = new Date()) {
        this.#finish(STATUS.FAILED, date);
        this.#error = copy({
            code: code ?? 'CALCULATION_FAILED',
            message: message ?? 'O cálculo falhou.',
            ...(problems ? { problems } : {})
        });
    }

    failIfStale(now = new Date()) {
        if (this.#status !== STATUS.RUNNING ||
            now.getTime() - this.#startedAt.getTime() <= STALE_AFTER_MS) {
            return false;
        }

        this.fail({ code: 'INTERRUPTED', message: 'O cálculo foi interrompido antes de terminar.' }, now);
        return true;
    }

    // Stock withdrawn by the calculation, for the stock-controlled products
    // of the snapshot (pizzas themselves are not stocked).
    get withdrawals() {
        const stocked = new Set(this.#inputs.stockSnapshot.items.map(item => item.productId));

        return (this.#result?.items ?? [])
            .filter(item => stocked.has(item.itemId) && item.withdrawn > 0)
            .map(item => ({ productId: item.itemId, quantity: item.withdrawn }));
    }

    get needsReplenishment() {
        return (this.#result?.items ?? []).some(item => item.replenishment > 0);
    }

    // Why the consumption cannot be confirmed, or null when it can.
    consumptionBlocker() {
        if (this.#mode !== MODE.OPERATIONAL) {
            return 'Um cálculo com encomendas simuladas nunca altera o stock.';
        }

        if (this.#status !== STATUS.COMPLETED) {
            return 'Só um cálculo concluído pode ter o consumo confirmado.';
        }

        if (this.#consumption) {
            return 'O consumo deste cálculo já foi confirmado.';
        }

        if (this.needsReplenishment) {
            return 'O stock não chega para estas encomendas: reponha o stock e recalcule antes de confirmar o consumo.';
        }

        return null;
    }

    confirmConsumption({ confirmedBy = null, confirmedAt = new Date() } = {}) {
        const blocker = this.consumptionBlocker();

        if (blocker) {
            throw new DomainValidationError(blocker);
        }

        this.#consumption = copy({ confirmedAt, confirmedBy, withdrawals: this.withdrawals });
    }

    toSummary() {
        return {
            id: this.#id,
            mode: this.#mode,
            simulated: this.simulated,
            orders: this.#orders.map(order => ({
                orderId: order.orderId,
                pizzas: order.items.reduce((sum, item) => sum + item.quantity, 0)
            })),
            status: this.#status,
            error: this.#error,
            needsReplenishment: this.needsReplenishment,
            consumptionConfirmedAt: this.#consumption?.confirmedAt ?? null,
            startedAt: this.#startedAt,
            finishedAt: this.#finishedAt
        };
    }

    toJSON() {
        const { planningDatasets, ...inputs } = this.#inputs;

        return {
            ...this.toSummary(),
            orders: this.#orders,
            inputs,
            result: this.#result,
            consumption: this.#consumption,
            requestedBy: this.#requestedBy
        };
    }
}

module.exports = BomCalculation;
