'use strict';

const DomainValidationError = require('../errors/DomainValidationError');

const TYPES = Object.freeze({
    ASSEMBLY_EMPLOYEE: 'ASSEMBLY_EMPLOYEE',
    OVEN: 'OVEN'
});

const RESOURCE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESOURCE_ID_MAX_LENGTH = 40;
const MAX_OVEN_SLOTS = 20;
const NAME_MAX_LENGTH = 80;

function fail(message, path) {
    return new DomainValidationError(message, [{ path, code: 'KITCHEN_RESOURCE_INVALID', message }]);
}

function placementCount(placement) {
    if (Array.isArray(placement)) {
        return placement.length;
    }

    return placement && typeof placement === 'object' ? 1 : 0;
}

// The 3D object a resource is shown on. The scene is a projection of the
// resources, never their authority, so a binding is optional.
function validateSceneBinding(binding, content, path) {
    if (binding === undefined || binding === null) {
        return null;
    }

    if (typeof binding !== 'object' || Array.isArray(binding)) {
        throw fail('A ligação à cena tem de ser um objeto.', path);
    }

    if (typeof binding.equipmentId === 'string') {
        const exists = (content.equipment ?? []).some(item => item.id === binding.equipmentId);

        if (!exists || binding.placement !== undefined) {
            throw fail(`O equipamento ${binding.equipmentId} não existe na configuração.`, path);
        }

        return { equipmentId: binding.equipmentId };
    }

    if (typeof binding.placement === 'string') {
        const placements = content.assemblyLine?.placements ?? {};
        const count = placementCount(placements[binding.placement]);
        const index = binding.index ?? 0;

        if (count === 0 || !Number.isInteger(index) || index < 0 || index >= count) {
            throw fail(`A posição ${binding.placement}[${index}] não existe na linha de montagem.`, path);
        }

        return { placement: binding.placement, index };
    }

    throw fail('A ligação à cena indica um equipamento (equipmentId) ou uma posição (placement).', path);
}

function validateResource(resource, content, path, checkSceneBindings) {
    if (!resource || typeof resource !== 'object' || Array.isArray(resource)) {
        throw fail('Cada recurso operacional tem de ser um objeto.', path);
    }

    const { id, type, name = null, capacity, sceneBinding = null } = resource;

    if (typeof id !== 'string' || id.length > RESOURCE_ID_MAX_LENGTH || !RESOURCE_ID_PATTERN.test(id)) {
        throw fail('O identificador do recurso usa minúsculas, dígitos e "-" (ex.: oven-1).', `${path}.id`);
    }

    if (!Object.values(TYPES).includes(type)) {
        throw fail(`O tipo do recurso tem de ser um de: ${Object.values(TYPES).join(', ')}.`, `${path}.type`);
    }

    if (name !== null && (typeof name !== 'string' || !name.trim() || name.length > NAME_MAX_LENGTH)) {
        throw fail(`O nome do recurso pode ter até ${NAME_MAX_LENGTH} caracteres.`, `${path}.name`);
    }

    // An assembly employee prepares one pizza at a time (AI07).
    const maxCapacity = type === TYPES.OVEN ? MAX_OVEN_SLOTS : 1;

    if (!Number.isInteger(capacity) || capacity < 1 || capacity > maxCapacity) {
        throw fail(
            type === TYPES.OVEN
                ? `Um forno tem entre 1 e ${MAX_OVEN_SLOTS} lugares para pizzas.`
                : 'Um empregado de montagem prepara uma pizza de cada vez (capacidade 1).',
            `${path}.capacity`
        );
    }

    return {
        id,
        type,
        name: name === null ? null : name.trim(),
        capacity,
        sceneBinding: checkSceneBindings
            ? validateSceneBinding(sceneBinding, content, `${path}.sceneBinding`)
            : sceneBinding
    };
}

// Assembly employees and ovens of a kitchen configuration (BCK13). Their
// number is a scenario parameter of each configuration, not a fixed limit.
// Scene bindings are checked with the rest of the renderable layout.
function validateOperationalResources(resources, content, { checkSceneBindings = true } = {}) {
    if (resources === undefined) {
        return [];
    }

    if (!Array.isArray(resources)) {
        throw fail('operationalResources tem de ser um array.', 'operationalResources');
    }

    const validated = resources.map((resource, index) =>
        validateResource(resource, content, `operationalResources[${index}]`, checkSceneBindings));

    const ids = validated.map(resource => resource.id);
    const repeated = ids.find((id, index) => ids.indexOf(id) !== index);

    if (repeated) {
        throw fail(`O recurso ${repeated} aparece mais do que uma vez.`, 'operationalResources');
    }

    return validated;
}

module.exports = {
    TYPES,
    MAX_OVEN_SLOTS,
    validateOperationalResources
};
