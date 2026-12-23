'use strict';

const ValidationError = require('../errors/ValidationError');
const PreparationTimingRules = require('../../domain/preparationTiming/PreparationTimingRules');

const VERSION_SEQUENCE = 'preparationTimingRules';

function versionOf(sequence) {
    return `TR-${String(sequence).padStart(3, '0')}`;
}

// A new version starts as a draft; it only applies once activated.
class CreatePreparationTimingRulesService {
    constructor({ preparationTimingRulesRepository, pizzaComponentTypeRepository, sequenceGenerator }) {
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
        this.sequenceGenerator = sequenceGenerator;
    }

    async execute({ assembly, cooking, componentTypeRoles, activities }, { userId = null } = {}) {
        const knownTypes = new Set((await this.pizzaComponentTypeRepository.search()).map(type => type.code));
        const unknown = Object.keys(componentTypeRoles ?? {}).find(code => !knownTypes.has(code));

        if (unknown) {
            throw new ValidationError(`O tipo de componente ${unknown} não existe.`, [
                { path: `componentTypeRoles.${unknown}`, code: 'COMPONENT_TYPE_UNKNOWN', message: 'Tipo inexistente.' }
            ]);
        }

        const version = versionOf(await this.sequenceGenerator.reserveRange(VERSION_SEQUENCE, 1));
        const rules = PreparationTimingRules.draft({
            version,
            assembly,
            cooking,
            componentTypeRoles,
            activities: activities ?? PreparationTimingRules.SPECIFICATION_DEFAULTS.activities,
            createdBy: userId,
            now: new Date()
        });

        return this.preparationTimingRulesRepository.create(rules);
    }
}

module.exports = CreatePreparationTimingRulesService;
