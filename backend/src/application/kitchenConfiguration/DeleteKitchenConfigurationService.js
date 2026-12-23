const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');
const ConflictError = require('../errors/ConflictError');

class DeleteKitchenConfigurationService {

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

        if (configuration.isActive) {
            throw new ConflictError(
                'Não é possível eliminar uma configuração ativa. Ative primeiro outra configuração.'
            );
        }

        const result =
            await this.kitchenConfigurationRepository.deleteById(
                configuration.code
            );

        if (!result.deleted) {

            if (result.reason === 'ACTIVE') {
                throw new ConflictError(
                    'Não é possível eliminar uma configuração ativa.'
                );
            }

            throw new NotFoundError(
                'Configuração de cozinha não encontrada.'
            );
        }

        return {
            message: 'Configuração de cozinha eliminada com sucesso.'
        };
    }
}

module.exports = DeleteKitchenConfigurationService;
