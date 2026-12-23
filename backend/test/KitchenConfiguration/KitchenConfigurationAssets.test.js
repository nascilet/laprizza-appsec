'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const KitchenConfiguration = require('../../src/domain/kitchenConfiguration/KitchenConfiguration');
const DomainValidationError = require('../../src/domain/errors/DomainValidationError');
const ImportKitchenConfigurationService = require('../../src/application/kitchenConfiguration/ImportKitchenConfigurationService');

const seedPath = path.resolve(__dirname, '../../src/infrastructure/database/seed-data/kitchen-configurations');
const frontendPublic = path.resolve(__dirname, '../../../frontend/public');
const seed = require(path.join(seedPath, 'laprizza-kitchen-conf-b.json'));

function configure(content) {
    return new KitchenConfiguration({ code: content.id, name: content.name, content });
}

function* bundledAssetReferences(value) {
    if (typeof value === 'string' && /^\/(models|textures)\//.test(value)) {
        yield value;
    } else if (value && typeof value === 'object') {
        for (const property of Object.values(value)) {
            yield* bundledAssetReferences(property);
        }
    }
}

test('the shipped layouts can be imported and reference files in the frontend', async () => {
    const service = new ImportKitchenConfigurationService({
        findById: async () => null,
        create: async configuration => configuration
    });

    for (const file of fs.readdirSync(seedPath).filter(name => name.endsWith('.json'))) {
        const content = require(path.join(seedPath, file));
        await assert.doesNotReject(() => service.execute({ content }), file);

        for (const reference of bundledAssetReferences(content)) {
            const pathname = decodeURIComponent(new URL(reference, 'https://assets.invalid/').pathname);
            assert.ok(fs.statSync(path.join(frontendPublic, pathname), { throwIfNoEntry: false })?.isFile(),
                `${file} references a missing frontend asset: ${reference}`);
        }
    }
});

test('decor and assembly placements require finite transforms and positive scales', () => {
    const negativeScale = structuredClone(seed);
    negativeScale.environment.decor.plateRack.scale.x = -1;
    assert.throws(() => configure(negativeScale), /environment\.decor\.plateRack\.scale\.x/);

    const missingRotation = structuredClone(seed);
    delete missingRotation.assemblyLine.placements.robotArms[0].rotation;
    assert.throws(() => configure(missingRotation), /assemblyLine\.placements\.robotArms\[0\]\.rotation/);
});

test('every decor and assembly placement is required', () => {
    const missingDecor = structuredClone(seed);
    delete missingDecor.environment.decor;
    assert.throws(() => configure(missingDecor), /environment\.decor/);

    const missingAssemblyPlacements = structuredClone(seed);
    delete missingAssemblyPlacements.assemblyLine.placements;
    assert.throws(() => configure(missingAssemblyPlacements), /assemblyLine\.placements/);

    const incompleteDecor = structuredClone(seed);
    delete incompleteDecor.environment.decor.plateRack;
    assert.throws(() => configure(incompleteDecor), /environment\.decor\.plateRack/);

    const incompleteAssembly = structuredClone(seed);
    delete incompleteAssembly.assemblyLine.placements.chimney;
    assert.throws(() => configure(incompleteAssembly), /assemblyLine\.placements\.chimney/);
});

test('the produce crates are an optional decor placement, validated when present', () => {
    const withoutCrates = structuredClone(seed);
    delete withoutCrates.environment.decor.produceCrates;
    assert.doesNotThrow(() => configure(withoutCrates));

    const withCrates = structuredClone(seed);
    withCrates.environment.decor.produceCrates = structuredClone(seed.environment.decor.pizzaPeel);
    assert.doesNotThrow(() => configure(withCrates));

    withCrates.environment.decor.produceCrates.scale.y = 0;
    assert.throws(() => configure(withCrates), /environment\.decor\.produceCrates\.scale\.y/);
});

test('older documents remain readable for repair and require placements to render', () => {
    const legacy = structuredClone(seed);
    legacy.environment.plateRack = structuredClone(legacy.environment.decor.plateRack);
    delete legacy.environment.plateRack.scale;
    delete legacy.environment.decor;
    delete legacy.assemblyLine.placements;

    const restored = KitchenConfiguration.restore({ code: legacy.id, name: legacy.name, content: legacy });
    assert.deepEqual(restored.toJSON().content, legacy);
    assert.throws(() => restored.assertRenderableLayout(), DomainValidationError);
});

test('HTTP(S) and relative asset locations do not require an extension', () => {
    const content = structuredClone(seed);
    content.equipment[0].model = { type: 'gltf', url: 'https://cdn.example.test/oven?version=2' };
    content.assemblyLine.models.robotArm = '//cdn.example.test/robot.glb';
    content.assemblyLine.materials.stainless = { roughnessMap: 'textures/steel%20material?rev=4' };
    assert.doesNotThrow(() => configure(content));
});

test('invalid or unsupported asset URLs are rejected', () => {
    const invalid = [
        42, '', ' ', '#asset', 'https:missing-slashes', 'https://',
        'file:///tmp/model.glb', 'data:image/png;base64,abcd',
        'https://someone:password@cdn.example.test/asset', '/models/model with spaces.glb',
        '/models/bad%encoding.glb', '/models\\robot.glb'
    ];

    for (const url of invalid) {
        const content = structuredClone(seed);
        content.equipment[0].model = { type: 'gltf', url };
        assert.throws(() => configure(content), DomainValidationError, JSON.stringify(url));
    }
});

test('malformed assembly models and material maps report the field', () => {
    const invalid = [
        ['assemblyLine.models', content => { content.assemblyLine.models = []; }],
        ['assemblyLine.models.pizzaOven', content => { content.assemblyLine.models.pizzaOven = 42; }],
        ['assemblyLine.materials.stainless', content => { content.assemblyLine.materials.stainless = true; }],
        ['assemblyLine.materials.rubber.normalMap', content => { content.assemblyLine.materials.rubber.normalMap = null; }],
        ['environment.floor.tileSize', content => { content.environment.floor.tileSize = 0; }],
        ['environment.walls.brick.roughness', content => { content.environment.walls.brick.roughness = -1; }],
        ['environment.surfaceDetail.colorMap', content => { delete content.environment.surfaceDetail.colorMap; }]
    ];

    for (const [field, change] of invalid) {
        const content = structuredClone(seed);
        change(content);
        assert.throws(() => configure(content), error =>
            error instanceof DomainValidationError && error.message.startsWith(field));
    }
});

test('an older record can still be read and repaired but its invalid assets cannot be activated', () => {
    const content = structuredClone(seed);
    content.assemblyLine.models.pizzaOven = 42;

    const restored = KitchenConfiguration.restore({ code: content.id, name: content.name, content });
    assert.equal(restored.toJSON().content.assemblyLine.models.pizzaOven, 42);
    assert.throws(() => restored.assertAssetReferences(), DomainValidationError);

    content.assemblyLine.models.pizzaOven = seed.assemblyLine.models.pizzaOven;
    assert.doesNotThrow(() => configure(content));
});
