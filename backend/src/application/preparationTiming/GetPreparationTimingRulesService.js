'use strict';

const NotFoundError = require('../errors/NotFoundError');

class GetPreparationTimingRulesService {
    constructor({ preparationTimingRulesRepository }) {
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
    }

    async list() {
        return this.preparationTimingRulesRepository.findAll();
    }

    // `version` may be "active".
    async execute(version) {
        const rules = version === 'active'
            ? await this.preparationTimingRulesRepository.findActive()
            : await this.preparationTimingRulesRepository.findByVersion(version);

        if (!rules) {
            throw new NotFoundError('Regras de tempo não encontradas.');
        }

        return rules;
    }
}

module.exports = GetPreparationTimingRulesService;
