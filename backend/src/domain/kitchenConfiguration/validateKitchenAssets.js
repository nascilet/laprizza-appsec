const DomainValidationError = require('../errors/DomainValidationError');

const ASSEMBLY_MODELS = ['doughDispenser', 'robotArm', 'pizzaOven'];
const ASSEMBLY_MATERIALS = ['stainless', 'darkMetal', 'cabinet', 'rubber', 'brick', 'robotOrange'];
const TEXTURE_MAPS = ['colorMap', 'roughnessMap', 'normalMap'];

function requireObject(value, field) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new DomainValidationError(`${field} tem de ser um objeto.`);
    }
}

function isAssetReference(value) {
    if (typeof value !== 'string' || !value || /^[?#]/.test(value) ||
        /[\s\\\p{Cc}]/u.test(value) || /%(?![0-9a-f]{2})/i.test(value) ||
        /^\/{3}/.test(value)) {
        return false;
    }

    if (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:\/\/[^/]/i.test(value)) {
        return false;
    }

    try {
        // Supply a base URL to parse relative asset references.
        const url = new URL(value, 'https://assets.invalid/');
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
    } catch {
        return false;
    }
}

function validateReference(value, field) {
    if (!isAssetReference(value)) {
        throw new DomainValidationError(`${field} tem de ser uma referência de recurso HTTP(S) ou um caminho relativo válido.`);
    }
}

function validateMaterial(value, field, { requireColorMap = false } = {}) {
    if (value === undefined) {
        return;
    }

    requireObject(value, field);

    for (const map of TEXTURE_MAPS) {
        if (value[map] !== undefined || (requireColorMap && map === 'colorMap')) {
            validateReference(value[map], `${field}.${map}`);
        }
    }

    for (const factor of ['metalness', 'roughness']) {
        const number = value[factor];
        if (number !== undefined && (!Number.isFinite(number) || number < 0 || number > 1)) {
            throw new DomainValidationError(`${field}.${factor} tem de ser um número entre 0 e 1.`);
        }
    }

    if (value.color !== undefined &&
        (!Number.isInteger(value.color) || value.color < 0 || value.color > 0xffffff)) {
        throw new DomainValidationError(`${field}.color tem de ser um inteiro RGB de 24 bits.`);
    }
}

function validateKitchenAssets(content) {
    for (const item of content.equipment) {
        if (item.model.type === 'gltf') {
            validateReference(item.model.url, `model.url de ${item.id}`);
        }
    }

    const { models, materials } = content.assemblyLine;
    if (models !== undefined) {
        requireObject(models, 'assemblyLine.models');
        for (const name of ASSEMBLY_MODELS) {
            if (models[name] !== undefined) {
                validateReference(models[name], `assemblyLine.models.${name}`);
            }
        }
    }

    if (materials !== undefined) {
        requireObject(materials, 'assemblyLine.materials');
        for (const name of ASSEMBLY_MATERIALS) {
            validateMaterial(materials[name], `assemblyLine.materials.${name}`);
        }
    }

    const { walls, floor, stainless, surfaceDetail } = content.environment ?? {};
    validateMaterial(walls?.brick, 'environment.walls.brick');
    validateMaterial(walls?.painted, 'environment.walls.painted');
    validateMaterial(floor, 'environment.floor');
    validateMaterial(stainless, 'environment.stainless');
    validateMaterial(surfaceDetail, 'environment.surfaceDetail', { requireColorMap: true });

    if (floor?.tileSize !== undefined && (!Number.isFinite(floor.tileSize) || floor.tileSize <= 0)) {
        throw new DomainValidationError('environment.floor.tileSize tem de ser um número positivo.');
    }
}

module.exports = validateKitchenAssets;
