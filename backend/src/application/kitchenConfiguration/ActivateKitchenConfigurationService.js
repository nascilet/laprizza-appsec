const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');

class ActivateKitchenConfigurationService {

    constructor(kitchenConfigurationRepository) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    async execute(id) {

        if (typeof id !== 'string' || !id.trim()) {
            throw new ValidationError(
                'O identificador da configuração é obrigatório.'
            );
        }

        const configuration =
            await this.kitchenConfigurationRepository.findById(id.trim());

        if (!configuration) {
            throw new NotFoundError(
                'Configuração de cozinha não encontrada.'
            );
        }

        configuration.assertRenderableLayout();
        configuration.assertAssetReferences();

        const activatedConfiguration =
            await this.kitchenConfigurationRepository.activate(
                configuration.code
            );

        if (!activatedConfiguration) {
            throw new NotFoundError(
                'Não foi possível encontrar a configuração para ativação.'
            );
        }

        return activatedConfiguration;
    }
}

module.exports = ActivateKitchenConfigurationService;
