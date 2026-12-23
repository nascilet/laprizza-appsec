'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const KitchenConfiguration = require('../../../src/domain/kitchenConfiguration/KitchenConfiguration');
const ResourceAvailabilityChange = require('../../../src/domain/kitchenResource/ResourceAvailabilityChange');
const PreparationTimingRules = require('../../../src/domain/preparationTiming/PreparationTimingRules');

const SEED = JSON.parse(fs.readFileSync(path.join(
    __dirname,
    '../../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json'
), 'utf8'));

function kitchen(contentChanges = {}) {
    const content = { ...structuredClone(SEED), ...contentChanges };

    return new KitchenConfiguration({ code: content.id, name: content.name, content });
}

function withResources(resources) {
    return () => kitchen({ operationalResources: resources });
}

function timingRules(overrides = {}) {
    return PreparationTimingRules.draft({
        version: 'TR-002',
        ...structuredClone(PreparationTimingRules.SPECIFICATION_DEFAULTS),
        createdBy: 'manager-1',
        now: new Date(),
        ...overrides
    });
}

describe('BCK13 - operational resources of a kitchen configuration', () => {
    test('the seeds have two assembly employees and two ovens with several slots', () => {
        const configuration = kitchen();

        assert.deepEqual(
            configuration.operationalResources.map(resource => [resource.id, resource.type, resource.capacity]),
            [['employee-1', 'ASSEMBLY_EMPLOYEE', 1], ['employee-2', 'ASSEMBLY_EMPLOYEE', 1], ['oven-1', 'OVEN', 3], ['oven-2', 'OVEN', 2]]
        );
        assert.equal(configuration.hasPlanningResources(), true);
        assert.deepEqual(configuration.findResource('oven-1').sceneBinding, { placement: 'pizzaOven', index: 0 });
        // VIS08: the seeds show both ovens in the 3D kitchen.
        assert.deepEqual(configuration.findResource('oven-2').sceneBinding, { placement: 'pizzaOven', index: 1 });
    });

    test('resource counts are scenario parameters, not fixed limits', () => {
        const resources = [
            ...Array.from({ length: 4 }, (_, i) => ({ id: `employee-${i + 1}`, type: 'ASSEMBLY_EMPLOYEE', capacity: 1 })),
            ...Array.from({ length: 3 }, (_, i) => ({ id: `oven-${i + 1}`, type: 'OVEN', capacity: 6 }))
        ];

        assert.equal(kitchen({ operationalResources: resources }).operationalResources.length, 7);
    });

    test('earlier configurations without resources stay valid but cannot be planned', () => {
        const { operationalResources, ...content } = structuredClone(SEED);
        const configuration = new KitchenConfiguration({ code: content.id, name: content.name, content });

        assert.deepEqual(configuration.operationalResources, []);
        assert.equal(configuration.hasPlanningResources(), false);
    });

    test('rejects invalid resources', () => {
        const oven = { id: 'oven-1', type: 'OVEN', capacity: 2 };

        assert.throws(withResources([oven, { ...oven }]), DomainValidationError);
        assert.throws(withResources([{ ...oven, id: 'Oven 1' }]), DomainValidationError);
        assert.throws(withResources([{ ...oven, type: 'FINISHING_EMPLOYEE' }]), DomainValidationError);
        assert.throws(withResources([{ ...oven, capacity: 0 }]), DomainValidationError);
        assert.throws(withResources([{ id: 'employee-1', type: 'ASSEMBLY_EMPLOYEE', capacity: 2 }]), DomainValidationError);
    });

    test('scene bindings must point to existing 3D objects', () => {
        const oven = { id: 'oven-1', type: 'OVEN', capacity: 2 };

        assert.throws(withResources([{ ...oven, sceneBinding: { placement: 'pizzaOven', index: 2 } }]), DomainValidationError);
        assert.throws(withResources([{ ...oven, sceneBinding: { placement: 'spaceship' } }]), DomainValidationError);
        assert.throws(withResources([{ ...oven, sceneBinding: { equipmentId: 'missing' } }]), DomainValidationError);
    });

    test('the oven placement accepts several ovens, and a binding to each of them', () => {
        const content = structuredClone(SEED);
        const [single] = [content.assemblyLine.placements.pizzaOven].flat();
        content.assemblyLine.placements.pizzaOven = [single, { ...single, position: { ...single.position, x: 1 } }];
        content.operationalResources[3].sceneBinding = { placement: 'pizzaOven', index: 1 };

        const configuration = new KitchenConfiguration({ code: content.id, name: content.name, content });

        assert.deepEqual(configuration.findResource('oven-2').sceneBinding, { placement: 'pizzaOven', index: 1 });
    });
});

describe('BCK13 - resource availability changes', () => {
    const oven = { id: 'oven-1', type: 'OVEN', capacity: 3 };
    const record = overrides => ResourceAvailabilityChange.record({
        id: 'change-1',
        kitchenConfigurationCode: 'laprizza-kitchen-conf-a',
        resource: oven,
        from: '2026-12-10T12:00:00Z',
        to: '2026-12-10T12:30:00Z',
        reason: 'Limpeza do forno',
        createdBy: 'manager-1',
        now: new Date(),
        ...overrides
    });

    test('records a blocking interval with a reason, for a whole resource or some oven slots', () => {
        assert.equal(record().unavailableSlots, null);
        assert.equal(record({ unavailableSlots: 2 }).unavailableSlots, 2);
        assert.equal(record({ to: null }).to, null);
    });

    test('rejects missing reasons, impossible intervals, unknown resources and invalid slots', () => {
        assert.throws(() => record({ reason: ' ' }), DomainValidationError);
        assert.throws(() => record({ to: '2026-12-10T11:00:00Z' }), error => error.details[0].code === 'AVAILABILITY_INTERVAL_INVALID');
        assert.throws(() => record({ resource: null }), error => error.details[0].code === 'KITCHEN_RESOURCE_MISSING');
        assert.throws(() => record({ unavailableSlots: 4 }), DomainValidationError);
        assert.throws(() => record({ resource: { id: 'employee-1', type: 'ASSEMBLY_EMPLOYEE', capacity: 1 }, unavailableSlots: 1 }),
            DomainValidationError);
    });

    test('is revoked once, with a reason, and then no longer applies', () => {
        const change = record();
        const from = new Date('2026-12-10T12:10:00Z');

        assert.equal(change.overlaps(from, null), true);
        assert.throws(() => change.revoke({ now: new Date(), revokedBy: 'manager-1', reason: '' }), DomainValidationError);
        change.revoke({ now: new Date(), revokedBy: 'manager-1', reason: 'Registado por engano' });
        assert.equal(change.overlaps(from, null), false);
        assert.throws(() => change.revoke({ now: new Date(), revokedBy: 'manager-1', reason: 'De novo' }), DomainValidationError);
    });
});

describe('BCK13 - preparation timing rules', () => {
    test('the specification values map component types to their roles', () => {
        const rules = timingRules();

        assert.equal(rules.status, 'DRAFT');
        assert.equal(rules.doughComponentTypeCode, 'BASE_DOUGH');
        assert.equal(rules.roleOf('TOPPING'), 'TOPPING');
        assert.deepEqual(rules.requiredResourceTypes(), ['ASSEMBLY_EMPLOYEE', 'OVEN']);
        assert.deepEqual(rules.toJSON().assembly, {
            doughBaseSeconds: 20, doughPerUnitSeconds: 5, sauceBaseSeconds: 10,
            saucePerDoughUnitSeconds: 3, perToppingOrCheeseEntrySeconds: 3
        });
        assert.throws(() => { rules.componentTypeRoles.BASE_DOUGH = 'TOPPING'; }, TypeError);
    });

    test('rejects invalid parameters and roles', () => {
        const defaults = PreparationTimingRules.SPECIFICATION_DEFAULTS;

        assert.throws(() => timingRules({ assembly: { ...defaults.assembly, doughBaseSeconds: -1 } }), DomainValidationError);
        assert.throws(() => timingRules({ cooking: { ...defaults.cooking, extra: 1 } }), DomainValidationError);
        assert.throws(() => timingRules({ componentTypeRoles: { BASE_DOUGH: 'DOUGH', WHOLEMEAL: 'DOUGH' } }), DomainValidationError);
        assert.throws(() => timingRules({ componentTypeRoles: { BASE_SAUCE: 'SAUCE' } }), DomainValidationError);
        assert.throws(() => timingRules({ version: 'v2' }), DomainValidationError);
    });

    test('rejects impossible dependencies between activities', () => {
        const impossible = code => error => error.details[0].code === code;

        assert.throws(() => timingRules({ activities: [{ code: 'ASSEMBLY', dependsOn: ['COOKING'] }, { code: 'COOKING', dependsOn: ['ASSEMBLY'] }] }),
            impossible('IMPOSSIBLE_DEPENDENCY'));
        assert.throws(() => timingRules({ activities: [{ code: 'ASSEMBLY', dependsOn: [] }, { code: 'COOKING', dependsOn: [] }] }),
            impossible('IMPOSSIBLE_DEPENDENCY'));
        assert.throws(() => timingRules({ activities: [{ code: 'ASSEMBLY', dependsOn: ['FINISHING'] }, { code: 'COOKING', dependsOn: ['ASSEMBLY'] }] }),
            impossible('IMPOSSIBLE_DEPENDENCY'));
        assert.throws(() => timingRules({ activities: [{ code: 'ASSEMBLY', dependsOn: [] }] }), DomainValidationError);
    });

    test('follows DRAFT -> ACTIVE -> RETIRED only', () => {
        const rules = timingRules();

        assert.throws(() => rules.retire(new Date()), DomainValidationError);
        rules.activate(new Date());
        assert.throws(() => rules.activate(new Date()), DomainValidationError);
        rules.retire(new Date());
        assert.equal(rules.status, 'RETIRED');
    });
});
