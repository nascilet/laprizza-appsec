
const kitchenConfigurationCode = require('./kitchenConfigurationCode');

const KitchenConfiguration = require(
    '../../domain/kitchenConfiguration/KitchenConfiguration'
);

const ValidationError = require('../errors/ValidationError');

class CreateKitchenConfigurationService {

    constructor(kitchenConfigurationRepository) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    async execute({ name, content }) {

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

        const normalizedName = name.trim();
        const code = await kitchenConfigurationCode(this.kitchenConfigurationRepository, content, normalizedName);

        const configurationContent = JSON.parse(
            JSON.stringify(content)
        );

        configurationContent.id = code;
        configurationContent.name = normalizedName;

        const configuration = new KitchenConfiguration({
            code,
            name: normalizedName,
            content: configurationContent,
            isActive: false
        });

        return this.kitchenConfigurationRepository.create(
            configuration
        );
    }
}

module.exports = CreateKitchenConfigurationService;
