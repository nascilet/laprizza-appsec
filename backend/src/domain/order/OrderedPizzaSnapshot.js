'use strict';

const { compareCodeUnits } = require('../shared/text');

const DomainValidationError = require('../errors/DomainValidationError');

const KINDS = Object.freeze({
    PREDEFINED: 'PREDEFINED',
    PERSONALIZED: 'PERSONALIZED'
});

function requireText(value, message) {
    if (typeof value !== 'string' || !value.trim()) {
        throw new DomainValidationError(message);
    }

    return value.trim();
}

function requirePrice(value, message) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new DomainValidationError(message);
    }

    return value;
}

function deepFreeze(value) {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function toCents(price) {
    return Math.round(price * 100);
}

function component(raw) {
    const productId = requireText(raw?.productId, 'Cada componente da pizza tem de identificar o produto.');
    const stockUnitsConsumed = raw.stockUnitsConsumed ?? null;

    if (stockUnitsConsumed !== null && (!Number.isSafeInteger(stockUnitsConsumed) || stockUnitsConsumed < 0)) {
        throw new DomainValidationError(`As unidades consumidas do componente ${productId} têm de ser um inteiro não negativo.`);
    }

    const allergenCodes = raw.allergenCodes ?? [];

    if (!Array.isArray(allergenCodes)) {
        throw new DomainValidationError(`Os alergénios do componente ${productId} têm de ser uma lista.`);
    }

    return {
        productId,
        name: requireText(raw.name, `O nome do componente ${productId} é obrigatório.`),
        pizzaComponentTypeCode: requireText(
            raw.pizzaComponentTypeCode,
            `O tipo do componente ${productId} é obrigatório.`
        ),
        stockUnitsConsumed,
        isAggregate: raw.isAggregate === true,
        unitPrice: requirePrice(raw.unitPrice, `O preço do componente ${productId} tem de ser um número não negativo.`),
        allergenCodes: [...new Set(allergenCodes)].sort(compareCodeUnits)
    };
}

// What was ordered, frozen at submission so catalogue changes never alter it.
// Component types and stock units are kept because AI07 timings depend on them.
class OrderedPizzaSnapshot {
    constructor({
        kind,
        sourceProductId = null,
        name,
        pizzaSizeCode,
        sizeName,
        components,
        allergenCodes = [],
        doughUnits
    } = {}) {
        if (!Object.values(KINDS).includes(kind)) {
            throw new DomainValidationError(
                `O tipo de pizza tem de ser um de: ${Object.values(KINDS).join(', ')}.`
            );
        }

        if (kind === KINDS.PREDEFINED && !sourceProductId) {
            throw new DomainValidationError('Uma pizza predefinida tem de identificar o produto do catálogo.');
        }

        if (!Array.isArray(components) || components.length === 0) {
            throw new DomainValidationError('Uma pizza tem de ter pelo menos um componente.');
        }

        const frozenComponents = components.map(component);
        const productIds = frozenComponents.map(item => item.productId);

        if (new Set(productIds).size !== productIds.length) {
            throw new DomainValidationError('O mesmo componente não pode aparecer duas vezes na mesma pizza.');
        }

        if (!Number.isSafeInteger(doughUnits) || doughUnits < 1) {
            throw new DomainValidationError(
                'A massa da pizza tem de ter uma quantidade inteira positiva de unidades neste tamanho.',
                [{ path: 'pizzaSizeCode', code: 'DOUGH_UNITS_MISSING', message: 'Unidades de massa em falta.' }]
            );
        }

        const allergens = new Set(allergenCodes);
        frozenComponents.forEach(item => item.allergenCodes.forEach(code => allergens.add(code)));

        this.kind = kind;
        this.sourceProductId = sourceProductId;
        this.name = requireText(name, 'O nome da pizza é obrigatório.');
        this.pizzaSizeCode = requireText(pizzaSizeCode, 'O tamanho da pizza é obrigatório.');
        this.sizeName = requireText(sizeName, 'O nome do tamanho da pizza é obrigatório.');
        this.components = frozenComponents;
        this.allergenCodes = [...allergens].sort(compareCodeUnits);
        this.doughUnits = doughUnits;
        this.unitPrice = frozenComponents.reduce((total, item) => total + toCents(item.unitPrice), 0) / 100;

        deepFreeze(this);
    }

    toJSON() {
        return {
            kind: this.kind,
            sourceProductId: this.sourceProductId,
            name: this.name,
            pizzaSizeCode: this.pizzaSizeCode,
            sizeName: this.sizeName,
            components: this.components.map(item => ({ ...item, allergenCodes: [...item.allergenCodes] })),
            allergenCodes: [...this.allergenCodes],
            doughUnits: this.doughUnits,
            unitPrice: this.unitPrice
        };
    }
}

OrderedPizzaSnapshot.KINDS = KINDS;

module.exports = OrderedPizzaSnapshot;
