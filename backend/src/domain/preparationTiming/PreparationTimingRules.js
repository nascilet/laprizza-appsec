'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { isReferenceCode } = require('../shared/identity');

const STATUSES = Object.freeze({
    DRAFT: 'DRAFT',
    ACTIVE: 'ACTIVE',
    RETIRED: 'RETIRED'
});

const ROLES = Object.freeze({
    DOUGH: 'DOUGH',
    SAUCE: 'SAUCE',
    CHEESE: 'CHEESE',
    TOPPING: 'TOPPING'
});

const ACTIVITY_RESOURCES = Object.freeze({
    ASSEMBLY: 'ASSEMBLY_EMPLOYEE',
    COOKING: 'OVEN'
});

const VERSION_PATTERN = /^TR-\d{3,}$/;

const ASSEMBLY_PARAMETERS = [
    'doughBaseSeconds',
    'doughPerUnitSeconds',
    'sauceBaseSeconds',
    'saucePerDoughUnitSeconds',
    'perToppingOrCheeseEntrySeconds'
];

const COOKING_PARAMETERS = [
    'firstDoughUnitSeconds',
    'perAdditionalDoughUnitSeconds',
    'perToppingEntrySeconds'
];

// The values of the Sprint 3 specification (AI07).
const SPECIFICATION_DEFAULTS = Object.freeze({
    assembly: {
        doughBaseSeconds: 20,
        doughPerUnitSeconds: 5,
        sauceBaseSeconds: 10,
        saucePerDoughUnitSeconds: 3,
        perToppingOrCheeseEntrySeconds: 3
    },
    cooking: {
        firstDoughUnitSeconds: 60,
        perAdditionalDoughUnitSeconds: 10,
        perToppingEntrySeconds: 5
    },
    componentTypeRoles: {
        BASE_DOUGH: ROLES.DOUGH,
        BASE_SAUCE: ROLES.SAUCE,
        CHEESE: ROLES.CHEESE,
        TOPPING: ROLES.TOPPING
    },
    activities: [
        { code: 'ASSEMBLY', dependsOn: [] },
        { code: 'COOKING', dependsOn: ['ASSEMBLY'] }
    ]
});

function fail(message, path, code = 'TIMING_RULES_INVALID') {
    return new DomainValidationError(message, [{ path, code, message }]);
}

function deepFreeze(value) {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function parameters(values, names, path) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
        throw fail(`${path} tem de ser um objeto.`, path);
    }

    const unknown = Object.keys(values).find(name => !names.includes(name));

    if (unknown) {
        throw fail(`${path}.${unknown} não é um parâmetro conhecido.`, `${path}.${unknown}`);
    }

    return Object.fromEntries(names.map(name => {
        const value = values[name];

        if (!Number.isSafeInteger(value) || value < 0 || value > 3600) {
            throw fail(`${path}.${name} tem de ser um número inteiro de segundos entre 0 e 3600.`, `${path}.${name}`);
        }

        return [name, value];
    }));
}

function componentTypeRoles(roles) {
    if (!roles || typeof roles !== 'object' || Array.isArray(roles) || Object.keys(roles).length === 0) {
        throw fail('O papel de cada tipo de componente é obrigatório.', 'componentTypeRoles');
    }

    for (const [code, role] of Object.entries(roles)) {
        if (!isReferenceCode(code)) {
            throw fail(`${code} não é um código de tipo de componente.`, `componentTypeRoles.${code}`);
        }

        if (!Object.values(ROLES).includes(role)) {
            throw fail(
                `O papel de ${code} tem de ser um de: ${Object.values(ROLES).join(', ')}.`,
                `componentTypeRoles.${code}`
            );
        }
    }

    // The dough units of a pizza come from its single dough component.
    if (Object.values(roles).filter(role => role === ROLES.DOUGH).length !== 1) {
        throw fail('Exatamente um tipo de componente tem o papel DOUGH.', 'componentTypeRoles');
    }

    return { ...roles };
}

// Assembly then cooking (AI07). Unknown, repeated, self or cyclic
// dependencies are impossible and rejected.
function activities(list) {
    if (!Array.isArray(list)) {
        throw fail('As atividades de preparação têm de ser uma lista.', 'activities');
    }

    const codes = list.map(activity => activity?.code);
    const expected = Object.keys(ACTIVITY_RESOURCES);

    if (codes.length !== expected.length || !expected.every(code => codes.includes(code))) {
        throw fail('As atividades de preparação são a montagem (ASSEMBLY) e o forno (COOKING).', 'activities');
    }

    const result = list.map((activity, index) => {
        const dependsOn = activity.dependsOn ?? [];

        if (!Array.isArray(dependsOn) || dependsOn.some(code => !codes.includes(code) || code === activity.code)) {
            throw fail(`A atividade ${activity.code} depende de uma atividade inexistente ou de si própria.`,
                `activities[${index}].dependsOn`, 'IMPOSSIBLE_DEPENDENCY');
        }

        return { code: activity.code, resourceType: ACTIVITY_RESOURCES[activity.code], dependsOn: [...new Set(dependsOn)] };
    });

    const byCode = new Map(result.map(activity => [activity.code, activity]));
    const visiting = new Set();
    const done = new Set();
    const visit = code => {
        if (done.has(code)) return;
        if (visiting.has(code)) {
            throw fail('As dependências entre atividades formam um ciclo.', 'activities', 'IMPOSSIBLE_DEPENDENCY');
        }
        visiting.add(code);
        byCode.get(code).dependsOn.forEach(visit);
        visiting.delete(code);
        done.add(code);
    };
    result.forEach(activity => visit(activity.code));

    if (!byCode.get('COOKING').dependsOn.includes('ASSEMBLY')) {
        throw fail('O forno (COOKING) só pode começar depois da montagem (ASSEMBLY).', 'activities', 'IMPOSSIBLE_DEPENDENCY');
    }

    return result;
}

// Versioned parameters of the assembly and cooking time rules (BCK13, AI07).
// The back end stores them; the planning service calculates the durations.
// A version never changes: a new version is created and activated, and the
// previous one is retired but kept, so saved plans can still be explained.
//
//   DRAFT --activate()--> ACTIVE --retire()--> RETIRED
class PreparationTimingRules {
    #version;
    #status;
    #assembly;
    #cooking;
    #componentTypeRoles;
    #activities;
    #createdBy;
    #createdAt;
    #activatedAt;
    #retiredAt;

    static draft({ version, assembly, cooking, componentTypeRoles: roles, activities: list, createdBy, now }) {
        return new PreparationTimingRules({
            version,
            status: STATUSES.DRAFT,
            assembly,
            cooking,
            componentTypeRoles: roles,
            activities: list,
            createdBy,
            createdAt: now
        });
    }

    constructor({
        version,
        status,
        assembly,
        cooking,
        componentTypeRoles: roles,
        activities: list,
        createdBy = null,
        createdAt,
        activatedAt = null,
        retiredAt = null
    } = {}) {
        if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
            throw fail('A versão das regras de tempo tem o formato TR-001.', 'version');
        }

        if (!Object.values(STATUSES).includes(status)) {
            throw fail(`O estado tem de ser um de: ${Object.values(STATUSES).join(', ')}.`, 'status');
        }

        this.#version = version;
        this.#status = status;
        this.#assembly = deepFreeze(parameters(assembly, ASSEMBLY_PARAMETERS, 'assembly'));
        this.#cooking = deepFreeze(parameters(cooking, COOKING_PARAMETERS, 'cooking'));
        this.#componentTypeRoles = deepFreeze(componentTypeRoles(roles));
        this.#activities = deepFreeze(activities(list));
        this.#createdBy = createdBy;
        this.#createdAt = new Date(createdAt);
        this.#activatedAt = activatedAt === null ? null : new Date(activatedAt);
        this.#retiredAt = retiredAt === null ? null : new Date(retiredAt);
    }

    get version() {
        return this.#version;
    }

    get status() {
        return this.#status;
    }

    get isActive() {
        return this.#status === STATUSES.ACTIVE;
    }

    get componentTypeRoles() {
        return this.#componentTypeRoles;
    }

    get activities() {
        return this.#activities;
    }

    get doughComponentTypeCode() {
        return Object.keys(this.#componentTypeRoles).find(code => this.#componentTypeRoles[code] === ROLES.DOUGH);
    }

    roleOf(componentTypeCode) {
        return this.#componentTypeRoles[componentTypeCode] ?? null;
    }

    requiredResourceTypes() {
        return [...new Set(this.#activities.map(activity => activity.resourceType))];
    }

    activate(now) {
        if (this.#status !== STATUSES.DRAFT) {
            throw new DomainValidationError(`Só uma versão em rascunho pode ser ativada (${this.#version} está ${this.#status}).`);
        }

        this.#status = STATUSES.ACTIVE;
        this.#activatedAt = new Date(now);
    }

    retire(now) {
        if (this.#status !== STATUSES.ACTIVE) {
            throw new DomainValidationError(`Só a versão ativa pode ser retirada (${this.#version} está ${this.#status}).`);
        }

        this.#status = STATUSES.RETIRED;
        this.#retiredAt = new Date(now);
    }

    toJSON() {
        return {
            version: this.#version,
            status: this.#status,
            unit: 's',
            assembly: { ...this.#assembly },
            cooking: { ...this.#cooking },
            componentTypeRoles: { ...this.#componentTypeRoles },
            activities: this.#activities.map(activity => ({ ...activity, dependsOn: [...activity.dependsOn] })),
            createdBy: this.#createdBy,
            createdAt: new Date(this.#createdAt),
            activatedAt: this.#activatedAt === null ? null : new Date(this.#activatedAt),
            retiredAt: this.#retiredAt === null ? null : new Date(this.#retiredAt)
        };
    }
}

PreparationTimingRules.STATUSES = STATUSES;
PreparationTimingRules.ROLES = ROLES;
PreparationTimingRules.SPECIFICATION_DEFAULTS = SPECIFICATION_DEFAULTS;

module.exports = PreparationTimingRules;
