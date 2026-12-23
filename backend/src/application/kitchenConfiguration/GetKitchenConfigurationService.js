const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');

class GetKitchenConfigurationService {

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

        return configuration;
    }
}

module.exports = GetKitchenConfigurationService;
