'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { referenceCodeFromName, requireReferenceCode } = require('../shared/identity');

// Identity (ADR-0024): a business code (e.g. BASE_DOUGH), fixed at creation
// and never changed by a rename. A new type has no version yet.
class PizzaComponentType {
    static create({ code = null, name, assemblyOrder, minComponents, maxComponents = null }) {
        const type = new PizzaComponentType({
            code: 'PENDING', name, assemblyOrder, minComponents, maxComponents
        });
        type.#code = requireReferenceCode(code ?? referenceCodeFromName(type.name), 'tipo de componente');
        return type;
    }

    #code;
    #version;
    #name;
    #assemblyOrder;
    #minComponents;
    #maxComponents;

    constructor({
        code,
        version = null,
        name,
        assemblyOrder,
        minComponents,
        maxComponents = null
    }) {
        this.#code = requireReferenceCode(code, 'tipo de componente');
        this.#version = version;

        this.update({
            name,
            assemblyOrder,
            minComponents,
            maxComponents
        });
    }

    get code() {
        return this.#code;
    }

    get version() {
        return this.#version;
    }

    get name() {
        return this.#name;
    }

    get assemblyOrder() {
        return this.#assemblyOrder;
    }

    get minComponents() {
        return this.#minComponents;
    }

    get maxComponents() {
        return this.#maxComponents;
    }

    update({
        name = this.#name,
        assemblyOrder = this.#assemblyOrder,
        minComponents = this.#minComponents,
        maxComponents = this.#maxComponents
    } = {}) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new DomainValidationError(
                'Component type name is required.'
            );
        }

        if (
            !Number.isSafeInteger(assemblyOrder) ||
            assemblyOrder < 1
        ) {
            throw new DomainValidationError(
                'Assembly order must be a positive integer.'
            );
        }

        if (
            !Number.isSafeInteger(minComponents) ||
            minComponents < 0
        ) {
            throw new DomainValidationError(
                'Minimum components must be a non-negative integer.'
            );
        }

        if (
            maxComponents !== null &&
            (
                !Number.isSafeInteger(maxComponents) ||
                maxComponents < minComponents
            )
        ) {
            throw new DomainValidationError(
                'Maximum components must be null or an integer greater than or equal to the minimum.'
            );
        }

        this.#name = name.trim();
        this.#assemblyOrder = assemblyOrder;
        this.#minComponents = minComponents;
        this.#maxComponents = maxComponents;

        return this;
    }

    toState() {
        return {
            code: this.#code,
            name: this.#name,
            assemblyOrder: this.#assemblyOrder,
            minComponents: this.#minComponents,
            maxComponents: this.#maxComponents
        };
    }

    toJSON() {
        return this.toState();
    }
}

module.exports = PizzaComponentType;
