const KitchenConfiguration = require(
    '../../domain/kitchenConfiguration/KitchenConfiguration'
);

const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');

class UpdateKitchenConfigurationService {

    constructor(kitchenConfigurationRepository) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    // Each update creates a new revision (BCK13). `expectedRevision` rejects
    // the update when the configuration changed since that revision was read.
    async execute({ code, name, content, expectedRevision = null }) {

        if (typeof code !== 'string' || !code.trim()) {
            throw new ValidationError(
                'O identificador da configuração é obrigatório.'
            );
        }

        if (typeof name !== 'string' || !name.trim()) {
            throw new ValidationError(
                'O nome da configuração é obrigatório.'
            );
        }

        if (
            !content ||
            typeof content !== 'object' ||
            Array.isArray(content)
        ) {
            throw new ValidationError(
                'O conteúdo da configuração tem de ser um objeto JSON.'
            );
        }

        const existingConfiguration =
            await this.kitchenConfigurationRepository.findById(code.trim());

        if (!existingConfiguration) {
            throw new NotFoundError(
                'Configuração de cozinha não encontrada.'
            );
        }

        const configurationContent = JSON.parse(
            JSON.stringify(content)
        );

        const normalizedName = name.trim();

        configurationContent.id = existingConfiguration.code;
        configurationContent.name = normalizedName;

        const updatedConfiguration = new KitchenConfiguration({
            code: existingConfiguration.code,
            name: normalizedName,
            content: configurationContent,
            isActive: existingConfiguration.isActive,
            createdAt: existingConfiguration.createdAt,
            updatedAt: new Date()
        });

        const result =
            await this.kitchenConfigurationRepository.update(
                updatedConfiguration,
                { expectedRevision }
            );

        if (!result) {
            throw new NotFoundError(
                'Configuração de cozinha não encontrada.'
            );
        }

        return result;
    }
}

module.exports = UpdateKitchenConfigurationService;
