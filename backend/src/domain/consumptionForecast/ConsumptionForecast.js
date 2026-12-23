const DomainValidationError = require('../errors/DomainValidationError');

const NAME_MAX_LENGTH = 100;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Omitted date/product/size combinations mean zero consumption (domain 3.23).
const OMITTED_ENTRIES_MEANING = 'ZERO_CONSUMPTION';

function isCalendarDate(value) {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function isIdentifier(value) {
    return typeof value === 'string' &&
        value.trim().length > 0 &&
        value === value.trim();
}

function invalid(problems) {
    return new DomainValidationError(problems[0].message, problems);
}

function entryKey(entry) {
    return `${entry.date}|${entry.productId}|${entry.pizzaSizeCode ?? ''}`;
}

function normalizeEntries(entries, startDate, endDate, problems) {
    if (!Array.isArray(entries)) {
        problems.push({
            path: 'entries',
            message: 'As entradas da previsão têm de ser uma lista.'
        });
        return [];
    }

    const seen = new Map();
    const normalized = [];

    entries.forEach((entry, index) => {
        const path = `entries[${index}]`;

        if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
            problems.push({ path, message: 'Cada entrada tem de ser um objeto.' });
            return;
        }

        const pizzaSizeCode = entry.pizzaSizeCode ?? null;
        const before = problems.length;

        if (!isCalendarDate(entry.date)) {
            problems.push({
                path: `${path}.date`,
                message: 'A data da entrada tem de estar no formato AAAA-MM-DD.'
            });
        } else if (
            isCalendarDate(startDate) && isCalendarDate(endDate) &&
            (entry.date < startDate || entry.date > endDate)
        ) {
            problems.push({
                path: `${path}.date`,
                message: `A data ${entry.date} está fora do período da previsão (${startDate} a ${endDate}).`
            });
        }

        if (!isIdentifier(entry.productId)) {
            problems.push({
                path: `${path}.productId`,
                message: 'O produto da entrada é obrigatório.'
            });
        }

        if (pizzaSizeCode !== null && !isIdentifier(pizzaSizeCode)) {
            problems.push({
                path: `${path}.pizzaSizeCode`,
                message: 'O tamanho de pizza da entrada é inválido.'
            });
        }

        if (!Number.isSafeInteger(entry.quantity) || entry.quantity < 0) {
            problems.push({
                path: `${path}.quantity`,
                message: 'A quantidade tem de ser um número inteiro não negativo.'
            });
        }

        if (problems.length > before) {
            return;
        }

        const value = Object.freeze({
            date: entry.date,
            productId: entry.productId,
            pizzaSizeCode,
            quantity: entry.quantity
        });

        const key = entryKey(value);

        if (seen.has(key)) {
            problems.push({
                path,
                message: `Entrada duplicada: já existe uma entrada para a mesma data, produto e tamanho (entries[${seen.get(key)}]).`
            });
            return;
        }

        seen.set(key, index);
        normalized.push(value);
    });

    return normalized;
}

// WEB07: daily consumption forecast (domain model 3.23 and 4.13).
class ConsumptionForecast {
    #id;
    #name;
    #startDate;
    #endDate;
    #entries;
    #version;
    #createdAt;
    #updatedAt;

    static get NAME_MAX_LENGTH() {
        return NAME_MAX_LENGTH;
    }

    static get OMITTED_ENTRIES_MEANING() {
        return OMITTED_ENTRIES_MEANING;
    }

    static isCalendarDate(value) {
        return isCalendarDate(value);
    }

    constructor({
        id,
        name,
        startDate,
        endDate,
        entries = [],
        version = 1,
        createdAt = null,
        updatedAt = null
    }) {
        if (!isIdentifier(id)) {
            throw new DomainValidationError('O identificador da previsão é obrigatório.');
        }

        if (!Number.isSafeInteger(version) || version < 1) {
            throw new DomainValidationError('A versão da previsão é inválida.');
        }

        this.#id = id;
        this.#version = version;
        this.#createdAt = createdAt;
        this.#updatedAt = updatedAt;

        this.#apply({ name, startDate, endDate, entries });
    }

    get id() { return this.#id; }
    get name() { return this.#name; }
    get startDate() { return this.#startDate; }
    get endDate() { return this.#endDate; }
    get entries() { return [...this.#entries]; }
    get version() { return this.#version; }
    get createdAt() { return this.#createdAt; }
    get updatedAt() { return this.#updatedAt; }

    // Every change produces a new version, so earlier executions keep
    // referring to the version they used (domain 3.23).
    replace({ name, startDate, endDate, entries }) {
        this.#apply({ name, startDate, endDate, entries });
        this.#version += 1;
    }

    #apply({ name, startDate, endDate, entries }) {
        const problems = [];

        const trimmedName = typeof name === 'string' ? name.trim() : '';

        if (!trimmedName || trimmedName.length > NAME_MAX_LENGTH) {
            problems.push({
                path: 'name',
                message: `O nome da previsão é obrigatório e não pode ter mais de ${NAME_MAX_LENGTH} caracteres.`
            });
        }

        if (!isCalendarDate(startDate)) {
            problems.push({
                path: 'startDate',
                message: 'A data de início tem de estar no formato AAAA-MM-DD.'
            });
        }

        if (!isCalendarDate(endDate)) {
            problems.push({
                path: 'endDate',
                message: 'A data de fim tem de estar no formato AAAA-MM-DD.'
            });
        }

        if (isCalendarDate(startDate) && isCalendarDate(endDate) && startDate > endDate) {
            problems.push({
                path: 'endDate',
                message: 'A data de início não pode ser posterior à data de fim.'
            });
        }

        const normalized = normalizeEntries(entries, startDate, endDate, problems);

        if (problems.length > 0) {
            throw invalid(problems);
        }

        this.#name = trimmedName;
        this.#startDate = startDate;
        this.#endDate = endDate;
        this.#entries = normalized.sort((a, b) =>
            a.date.localeCompare(b.date) ||
            a.productId.localeCompare(b.productId) ||
            (a.pizzaSizeCode ?? '').localeCompare(b.pizzaSizeCode ?? '')
        );
    }

    toJSON() {
        return {
            id: this.#id,
            name: this.#name,
            startDate: this.#startDate,
            endDate: this.#endDate,
            version: this.#version,
            omittedEntriesMeaning: OMITTED_ENTRIES_MEANING,
            entries: this.#entries.map(entry => ({ ...entry })),
            createdAt: this.#createdAt,
            updatedAt: this.#updatedAt
        };
    }
}

module.exports = ConsumptionForecast;
