const ValidationError = require('../errors/ValidationError');
const PizzaConfigurationValidator = require('../pizzaConfiguration/PizzaConfigurationValidator');

// Only on creation and explicit updates: existing configurations are not
// revalidated when component types change.
class DefaultPizzaConfigurationValidator {
    constructor({ productRepository, pizzaComponentTypeRepository }) {
        this.pizzaConfigurationValidator = new PizzaConfigurationValidator({
            productRepository,
            pizzaComponentTypeRepository
        });
    }

    async validate(predefinedPizza) {
        const { components } =
            predefinedPizza.defaultPizzaConfiguration;

        if (components.includes(predefinedPizza.id)) {
            throw new ValidationError(
                'A predefined pizza cannot be a component of its own configuration.'
            );
        }

        await this.pizzaConfigurationValidator.validate(components, {
            label: 'Default pizza configuration'
        });
    }
}

module.exports = DefaultPizzaConfigurationValidator;
