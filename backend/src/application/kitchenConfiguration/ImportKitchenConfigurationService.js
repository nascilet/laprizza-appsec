const kitchenConfigurationCode = require('./kitchenConfigurationCode');

const KitchenConfiguration = require(
    '../../domain/kitchenConfiguration/KitchenConfiguration'
);

const ValidationError = require('../errors/ValidationError');

class ImportKitchenConfigurationService {

    constructor(kitchenConfigurationRepository) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    async execute({ content }) {

        if (
            !content ||
            typeof content !== 'object' ||
            Array.isArray(content)
        ) {
            throw new ValidationError(
                'O ficheiro importado tem de conter um objeto JSON válido.'
            );
        }

        if (
            typeof content.name !== 'string' ||
            !content.name.trim()
        ) {
            throw new ValidationError(
                'A configuração importada tem de possuir um nome.'
            );
        }

        const normalizedName = content.name.trim();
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

module.exports = ImportKitchenConfigurationService;
