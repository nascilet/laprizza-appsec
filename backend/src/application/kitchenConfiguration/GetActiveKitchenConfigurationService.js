const NotFoundError = require('../errors/NotFoundError');
const ConflictError = require('../errors/ConflictError');
const DomainValidationError = require('../../domain/errors/DomainValidationError');

class GetActiveKitchenConfigurationService {

    constructor(kitchenConfigurationRepository) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    async execute() {

        const configuration =
            await this.kitchenConfigurationRepository.findActive();

        if (!configuration) {
            throw new NotFoundError(
                'Não existe nenhuma configuração de cozinha ativa.'
            );
        }

        try {
            configuration.assertRenderableLayout();
        } catch (error) {
            if (!(error instanceof DomainValidationError)) {
                throw error;
            }
            throw new ConflictError(
                'A configuração de cozinha ativa precisa de ser atualizada ou substituída.',
                'KITCHEN_LAYOUT_INCOMPATIBLE'
            );
        }

        return configuration;
    }
}

module.exports = GetActiveKitchenConfigurationService;
