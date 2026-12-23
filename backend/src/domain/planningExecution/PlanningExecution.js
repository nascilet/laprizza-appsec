const DomainValidationError = require('../errors/DomainValidationError');

const STATUS = Object.freeze({
    RUNNING: 'RUNNING',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED'
});

// The AI05 timeout is 30 s; an execution still RUNNING after this time was
// interrupted (e.g. the server restarted) and must not block the forecast.
const STALE_AFTER_MS = 5 * 60 * 1000;

const INTERRUPTED = Object.freeze({
    code: 'INTERRUPTED',
    message: 'A execução foi interrompida antes de terminar.'
});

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

// WEB07: one execution of a consumption forecast through the AI service.
// It keeps a copy of every input used (forecast version, stock snapshot,
// BOM version, supplier scenario), so later changes never alter its meaning
// (domain 3.25, 3.26, 4.15). It never changes stock.
class PlanningExecution {
    #id;
    #forecastId;
    #referenceDate;
    #inputs;
    #status;
    #result;
    #error;
    #startedAt;
    #finishedAt;

    static get STATUS() {
        return STATUS;
    }

    static get STALE_AFTER_MS() {
        return STALE_AFTER_MS;
    }

    static start({ id, referenceDate, inputs, startedAt }) {
        return new PlanningExecution({
            id,
            forecastId: inputs?.forecast?.id,
            referenceDate,
            inputs,
            status: STATUS.RUNNING,
            startedAt
        });
    }

    constructor({
        id,
        forecastId,
        referenceDate,
        inputs,
        status,
        result = null,
        error = null,
        startedAt,
        finishedAt = null
    }) {
        if (typeof id !== 'string' || !id) {
            throw new DomainValidationError('O identificador da execução é obrigatório.');
        }

        if (typeof forecastId !== 'string' || !forecastId) {
            throw new DomainValidationError('A execução tem de referir uma previsão.');
        }

        if (!inputs?.forecast || !Number.isSafeInteger(inputs.forecast.version) ||
            !inputs.stockSnapshot || !inputs.bom) {
            throw new DomainValidationError(
                'A execução tem de registar a versão da previsão, o stock e a BOM utilizados.'
            );
        }

        if (!Object.values(STATUS).includes(status)) {
            throw new DomainValidationError('Estado de execução inválido.');
        }

        if (!(startedAt instanceof Date)) {
            throw new DomainValidationError('A data de início da execução é obrigatória.');
        }

        this.#id = id;
        this.#forecastId = forecastId;
        this.#referenceDate = referenceDate;
        this.#inputs = copy(inputs);
        this.#status = status;
        this.#result = copy(result);
        this.#error = copy(error);
        this.#startedAt = startedAt;
        this.#finishedAt = finishedAt;
    }

    get id() { return this.#id; }
    get forecastId() { return this.#forecastId; }
    get referenceDate() { return this.#referenceDate; }
    get inputs() { return this.#inputs; }
    get status() { return this.#status; }
    get result() { return this.#result; }
    get error() { return this.#error; }
    get startedAt() { return this.#startedAt; }
    get finishedAt() { return this.#finishedAt; }

    // Any simulated input makes the calculation a simulation (domain 4.15).
    get simulated() {
        return this.#inputs.supplierScenario?.simulated === true;
    }

    #finish(status, date) {
        if (this.#status !== STATUS.RUNNING) {
            throw new DomainValidationError('A execução já terminou.');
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
            code: code ?? 'EXECUTION_FAILED',
            message: message ?? 'A execução falhou.',
            ...(problems ? { problems } : {})
        });
    }

    isStale(now = new Date()) {
        return this.#status === STATUS.RUNNING &&
            now.getTime() - this.#startedAt.getTime() > STALE_AFTER_MS;
    }

    // A RUNNING execution left behind by an interruption is reported as failed.
    failIfStale(now = new Date()) {
        if (!this.isStale(now)) {
            return false;
        }

        this.fail(INTERRUPTED, now);
        return true;
    }

    toSummary() {
        return {
            id: this.#id,
            forecastId: this.#forecastId,
            forecastVersion: this.#inputs.forecast.version,
            forecastName: this.#inputs.forecast.name,
            referenceDate: this.#referenceDate,
            supplierScenario: this.#inputs.supplierScenario
                ? {
                    id: this.#inputs.supplierScenario.id,
                    version: this.#inputs.supplierScenario.version
                }
                : null,
            status: this.#status,
            simulated: this.simulated,
            error: this.#error,
            startedAt: this.#startedAt,
            finishedAt: this.#finishedAt
        };
    }

    toJSON() {
        return {
            ...this.toSummary(),
            inputs: this.#inputs,
            result: this.#result
        };
    }
}

module.exports = PlanningExecution;
