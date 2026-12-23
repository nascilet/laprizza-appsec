'use strict';

const NotFoundError = require('../errors/NotFoundError');

// Saved plans and playback load the revision they were made with (BCK14, WEB10).
class GetKitchenConfigurationRevisionService {
    constructor({ kitchenConfigurationRepository }) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    async execute(code, revision) {
        const configuration = await this.kitchenConfigurationRepository.findRevision(code, revision);

        if (!configuration) {
            throw new NotFoundError('Revisão da configuração de cozinha não encontrada.');
        }

        return configuration;
    }
}

module.exports = GetKitchenConfigurationRevisionService;
