const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// ADR-0001: Clean Architecture dependency rule.
//
//   Domain         -> (nothing outside Domain)
//   Application    -> Domain
//   Presentation   -> Application, Domain
//   Infrastructure -> Application, Domain
//   main           -> any layer

const SRC = path.resolve(__dirname, '..', '..', 'src');
const LAYERS = ['domain', 'application', 'presentation', 'infrastructure', 'main'];

const ALLOWED = {
    domain: ['domain'],
    application: ['application', 'domain'],
    presentation: ['presentation', 'application', 'domain'],
    infrastructure: ['infrastructure', 'application', 'domain'],
    main: LAYERS
};

const FORBIDDEN_PACKAGES = {
    domain: ['mongoose', 'express', 'jsonwebtoken', 'bcryptjs', 'nodemailer', 'openid-client', 'multer', 'awilix'],
    application: ['mongoose', 'express', 'jsonwebtoken', 'bcryptjs', 'nodemailer', 'openid-client', 'multer', 'awilix']
};

function sourceFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return entry.name.endsWith('.js') ? [full] : [];
    });
}

function layerOf(file) {
    return path.relative(SRC, file).split(path.sep)[0];
}

function requiredModules(file) {
    const source = fs.readFileSync(file, 'utf8');
    return [...source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match => match[1]);
}

const files = sourceFiles(SRC).filter(file => LAYERS.includes(layerOf(file)));

describe('ADR-0001 - Layer dependencies', () => {
    test('each layer only depends on the layers allowed by the dependency rule', () => {
        const violations = [];

        for (const file of files) {
            const layer = layerOf(file);

            for (const request of requiredModules(file).filter(r => r.startsWith('.'))) {
                const target = path.resolve(path.dirname(file), request);
                const targetLayer = layerOf(target);

                if (LAYERS.includes(targetLayer) && !ALLOWED[layer].includes(targetLayer)) {
                    violations.push(`${path.relative(SRC, file)} -> ${path.relative(SRC, target)}`);
                }
            }
        }

        assert.deepEqual(violations, []);
    });

    test('Domain and Application do not use frameworks or technical libraries', () => {
        const violations = [];

        for (const file of files) {
            const forbidden = FORBIDDEN_PACKAGES[layerOf(file)] ?? [];

            for (const request of requiredModules(file)) {
                if (forbidden.includes(request)) {
                    violations.push(`${path.relative(SRC, file)} requires ${request}`);
                }
            }
        }

        assert.deepEqual(violations, []);
    });

    test('Domain and Application do not read the process environment', () => {
        const violations = files
            .filter(file => ['domain', 'application'].includes(layerOf(file)))
            .filter(file => /process\.env/.test(fs.readFileSync(file, 'utf8')))
            .map(file => path.relative(SRC, file));

        assert.deepEqual(violations, []);
    });

    test('only the Presentation layer expresses HTTP status codes (ADR-0006)', () => {
        const violations = files
            .filter(file => !['presentation', 'main'].includes(layerOf(file)))
            .filter(file => /\.(statusCode|status)\s*=\s*\d{3}/.test(fs.readFileSync(file, 'utf8')))
            .map(file => path.relative(SRC, file));

        assert.deepEqual(violations, []);
    });

    test('controllers and middleware do not access repositories directly', () => {
        const violations = files
            .filter(file => /presentation\/(controllers|middleware)\//.test(path.relative(SRC, file)))
            .filter(file => /\b\w+Repository\b/.test(fs.readFileSync(file, 'utf8')))
            .map(file => path.relative(SRC, file));

        assert.deepEqual(violations, []);
    });
});
