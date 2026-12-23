const ValidationError = require('../errors/ValidationError');

// Component and cardinality rules shared by predefined pizzas (BCK10) and
// ordered pizzas (BCK12).
class PizzaConfigurationValidator {
    constructor({ productRepository, pizzaComponentTypeRepository }) {
        this.productRepository = productRepository;
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async validate(componentIds, { label = 'Pizza configuration' } = {}) {
        const components = [];

        for (const componentId of componentIds) {
            const component = await this.productRepository.findById(componentId);

            if (!component) {
                throw new ValidationError(
                    `Pizza component does not exist: ${componentId}`
                );
            }

            if (component.pizzaComponentTypeCode === null) {
                throw new ValidationError(
                    `Product is not a pizza component: ${componentId}`
                );
            }

            if (!component.active) {
                throw new ValidationError(
                    `Inactive products cannot be included in a ${label.charAt(0).toLowerCase()}${label.slice(1)}: ${componentId}`
                );
            }

            components.push(component);
        }

        const componentTypeCodes = components.map(component => component.pizzaComponentTypeCode);
        const componentTypes = await this.pizzaComponentTypeRepository.search();

        for (const typeId of new Set(componentTypeCodes)) {
            if (!componentTypes.some(type => type.code === typeId)) {
                throw new ValidationError(
                    `Pizza component type does not exist: ${typeId}`
                );
            }
        }

        for (const type of componentTypes) {
            const count = componentTypeCodes.filter(typeId => typeId === type.code).length;

            if (count < type.minComponents) {
                throw new ValidationError(
                    `${label} requires at least ${type.minComponents} component(s) of type ${type.name}.`
                );
            }

            if (type.maxComponents !== null && count > type.maxComponents) {
                throw new ValidationError(
                    `${label} allows at most ${type.maxComponents} component(s) of type ${type.name}.`
                );
            }
        }

        return { components, componentTypes };
    }
}

module.exports = PizzaConfigurationValidator;
