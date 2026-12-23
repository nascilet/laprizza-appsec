const findPredefinedPizza = require('./findPredefinedPizza');

class UpdateDefaultPizzaConfigurationService {
    constructor(productRepository, defaultPizzaConfigurationValidator) {
        this.productRepository = productRepository;
        this.defaultPizzaConfigurationValidator =
            defaultPizzaConfigurationValidator;
    }

    async execute(id, { components }) {
        const predefinedPizza =
            await findPredefinedPizza(this.productRepository, id);

        predefinedPizza.defineDefaultPizzaConfiguration({ components });

        await this.defaultPizzaConfigurationValidator.validate(
            predefinedPizza
        );

        return this.productRepository.update(predefinedPizza);
    }
}

module.exports = UpdateDefaultPizzaConfigurationService;
