const { randomUUID } = require('node:crypto');
const Product = require('../../domain/product/Product');

class CreatePredefinedPizzaService {
    constructor(
        productRepository,
        productReferenceValidator,
        defaultPizzaConfigurationValidator,
        generateId = randomUUID
    ) {
        this.productRepository = productRepository;
        this.productReferenceValidator = productReferenceValidator;
        this.defaultPizzaConfigurationValidator =
            defaultPizzaConfigurationValidator;
        this.generateId = generateId;
    }

    async execute({
        name,
        description,
        categoryCode,
        allergenCodes = [],
        components
    }) {
        // A predefined pizza is a sellable Product without a fixed price:
        // its price depends on the pizza size and its components.
        const predefinedPizza = new Product({
            id: this.generateId(),
            name,
            description,
            categoryCode,
            allergenCodes,
            isSellable: true,
            sellingInformation: null,
            defaultPizzaConfiguration: { components }
        });

        await this.productReferenceValidator.validate(predefinedPizza);
        await this.defaultPizzaConfigurationValidator.validate(
            predefinedPizza
        );

        return this.productRepository.create(predefinedPizza);
    }
}

module.exports = CreatePredefinedPizzaService;
