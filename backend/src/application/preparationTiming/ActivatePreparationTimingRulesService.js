'use strict';

const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const PreparationTimingRules = require('../../domain/preparationTiming/PreparationTimingRules');

// Activation checks what the rules depend on: every pizza component type has
// a timing role, and the active kitchen has the resources each activity needs.
// The previous active version is retired in the same transaction.
class ActivatePreparationTimingRulesService {
    constructor({
        preparationTimingRulesRepository,
        pizzaComponentTypeRepository,
        kitchenConfigurationRepository,
        transactionManager
    }) {
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.transactionManager = transactionManager;
    }

    async execute(version) {
        const rules = await this.preparationTimingRulesRepository.findByVersion(version);

        if (!rules) {
            throw new NotFoundError('Regras de tempo não encontradas.');
        }

        if (rules.status !== PreparationTimingRules.STATUSES.DRAFT) {
            throw new ConflictError(`Só uma versão em rascunho pode ser ativada (${rules.version} está ${rules.status}).`, 'INVALID_TRANSITION');
        }

        const types = await this.pizzaComponentTypeRepository.search();
        const withoutRole = types.find(type => rules.roleOf(type.code) === null);

        if (withoutRole) {
            throw new ConflictError(
                `O tipo de componente ${withoutRole.code} não tem papel nas regras de tempo.`,
                'COMPONENT_TYPE_ROLE_MISSING'
            );
        }

        const kitchen = await this.kitchenConfigurationRepository.findActive();
        const missing = rules.requiredResourceTypes()
            .find(type => !kitchen?.operationalResources.some(resource => resource.type === type));

        if (missing) {
            throw new ConflictError(
                `A cozinha ativa não tem recursos do tipo ${missing}, de que as regras precisam.`,
                'KITCHEN_RESOURCE_MISSING'
            );
        }

        return this.transactionManager.runInTransaction(async transaction => {
            const now = new Date();
            const current = await this.preparationTimingRulesRepository.findActive(transaction);

            if (current) {
                current.retire(now);
                await this.preparationTimingRulesRepository.save(current, transaction);
            }

            rules.activate(now);
            await this.preparationTimingRulesRepository.save(rules, transaction);

            return rules;
        });
    }
}

module.exports = ActivatePreparationTimingRulesService;
