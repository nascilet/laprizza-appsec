'use strict';

const path = require('node:path');

const {
    createContainer,
    asClass,
    listModules,
    InjectionMode
} = require('awilix');

// Composition root (ADR-0023): classes are registered by convention and resolved
// by constructor parameter name, so a class asks for `productRepository` and gets
// the MongoDB adapter without knowing it.

const SRC_DIR = path.resolve(__dirname, '..');

// Application port definitions (abstract repositories) are deliberately not
// matched, so a port name always resolves to its adapter.
const MODULE_PATTERNS = Object.freeze([
    'application/**/*Service.js',
    'application/**/*Validator.js',
    'application/**/*Assembler.js',

    'infrastructure/database/repositories/*.js',
    'infrastructure/database/adapters/*.js',
    'infrastructure/filesystem/repositories/*.js',
    'infrastructure/security/*.js',
    'infrastructure/email/*.js',
    'infrastructure/config/*.js',
    'infrastructure/planning/repositories/*Repository.js',
    'infrastructure/planning/Http*.js',
    'infrastructure/identity/*.js',
    'infrastructure/media/*.js',

    'presentation/controllers/*.js',
    'presentation/middleware/*Middleware.js',
    'presentation/security/*.js'
]);

const TECHNOLOGY_PREFIXES = /^(Mongo|Local|Bcrypt|Json|Google|Environment|Http|Uuid|Sharp)(?=[A-Z])/;

const INFRASTRUCTURE_DIR = 'infrastructure' + path.sep;

// Adapters drop their technology prefix to take the name of the port they
// implement: MongoProductRepository -> productRepository.
function registrationName(className, { adapter = false } = {}) {
    const name = adapter ? className.replace(TECHNOLOGY_PREFIXES, '') : className;

    return name.charAt(0).toLowerCase() + name.slice(1);
}

// Constructors that receive a single destructured object get the container
// cradle (PROXY); positional constructors are resolved by parameter name
// (CLASSIC). Parameters with default values keep their default when no
// registration with that name exists.
function injectionModeOf(Class) {
    return /constructor\s*\(\s*\{/.test(Class.toString())
        ? InjectionMode.PROXY
        : InjectionMode.CLASSIC;
}

const PORTS_DIR = path.join(SRC_DIR, 'application', 'interfaces') + path.sep;

// A port may be named like a service (e.g. PlanningService); it must never be
// registered, or it would shadow the adapter that implements it.
function isPortDefinition(modulePath) {
    return path.resolve(modulePath).startsWith(PORTS_DIR);
}

function loadModule(modulePath) {
    const exported = require(modulePath);

    if (typeof exported !== 'function' || !/^class\s/.test(exported.toString())) {
        throw new Error(
            `Dependency module must export a class: ${path.relative(SRC_DIR, modulePath)}`
        );
    }

    return exported;
}

function registerModules(container) {
    const registered = new Map();

    const modules = listModules(MODULE_PATTERNS, { cwd: SRC_DIR })
        .filter(({ path: modulePath }) => !isPortDefinition(modulePath));

    for (const { path: modulePath } of modules) {
        const Class = loadModule(modulePath);
        const name = registrationName(Class.name, {
            adapter: path.relative(SRC_DIR, modulePath).startsWith(INFRASTRUCTURE_DIR)
        });

        if (registered.has(name)) {
            throw new Error(
                `Duplicate dependency name "${name}": ` +
                `${registered.get(name)} and ${path.relative(SRC_DIR, modulePath)}`
            );
        }

        registered.set(name, path.relative(SRC_DIR, modulePath));

        container.register(
            name,
            asClass(Class)
                .singleton()
                .setInjectionMode(injectionModeOf(Class))
        );
    }
}

function buildContainer() {
    // strict: a singleton can only depend on singletons, and resolving an
    // unregistered dependency fails instead of returning undefined.
    const container = createContainer({ strict: true });

    registerModules(container);

    return container;
}

module.exports = {
    buildContainer,
    registrationName
};
