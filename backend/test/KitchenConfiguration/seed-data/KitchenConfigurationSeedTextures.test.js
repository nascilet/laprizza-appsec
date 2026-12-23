const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const KitchenConfiguration = require(
    '../../../src/domain/kitchenConfiguration/KitchenConfiguration'
);

const SEED_DIR = path.join(
    __dirname,
    '../../../src/infrastructure/database/seed-data/kitchen-configurations'
);

const seedFiles = fs
    .readdirSync(SEED_DIR)
    .filter(file => file.endsWith('.json'));

function readSeed(file) {
    return JSON.parse(fs.readFileSync(path.join(SEED_DIR, file), 'utf8'));
}

/**
 * VIS04: lista as definições de material PBR dos modelos procedurais
 * que o viewer lê do JSON do backend.
 */
function materialDefinitions(content) {
    const environment = content.environment ?? {};
    const walls = environment.walls ?? {};
    const assemblyMaterials = content.assemblyLine?.materials ?? {};

    return {
        'environment.walls.brick': walls.brick,
        'environment.walls.painted': walls.painted,
        'environment.floor': environment.floor,
        'environment.stainless': environment.stainless,
        'environment.surfaceDetail': environment.surfaceDetail,
        ...Object.fromEntries(
            ['stainless', 'darkMetal', 'cabinet', 'rubber', 'brick', 'robotOrange']
                .map(key => [`assemblyLine.materials.${key}`, assemblyMaterials[key]])
        )
    };
}

describe('VIS04 - Kitchen configuration seed textures', () => {
    test('there are seed kitchen configurations', () => {
        assert.ok(seedFiles.length > 0);
    });

    for (const file of seedFiles) {
        describe(file, () => {
            const content = readSeed(file);

            test('is a valid kitchen configuration', () => {
                // Como na importação (WEB06): o código é o id do documento em minúsculas.
                const code = content.id.trim().toLowerCase();

                assert.doesNotThrow(() => new KitchenConfiguration({
                    code,
                    name: content.name,
                    content: { ...content, id: code }
                }));
            });

            for (const [field, definition] of Object.entries(materialDefinitions(content))) {
                test(`${field} has a colour map and a roughness, bump or normal map`, () => {
                    assert.ok(definition, `${field} is missing`);
                    assert.equal(typeof definition.colorMap, 'string');
                    assert.ok(definition.colorMap.length > 0);
                    assert.ok(
                        Boolean(
                            definition.roughnessMap ||
                            definition.bumpMap ||
                            definition.normalMap
                        ),
                        `${field} needs a roughness, bump or normal map`
                    );
                });
            }
        });
    }
});