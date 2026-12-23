
const findPredefinedPizza = require('./findPredefinedPizza');

// Includes inactive components, so the Manager can see and replace them.
class GetDefaultPizzaConfigurationService {
    constructor(productRepository, pizzaComponentTypeRepository) {
        this.productRepository = productRepository;
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async execute(id) {
        const predefinedPizza =
            await findPredefinedPizza(this.productRepository, id);

        const [products, componentTypes] = await Promise.all([
            this.productRepository.findByIds(
                predefinedPizza.defaultPizzaConfiguration.components
            ),
            this.pizzaComponentTypeRepository.search()
        ]);

        return this.describe(
            predefinedPizza,
            new Map(products.map(product => [product.id, product])),
            componentTypes
        );
    }

    // Same description on products already loaded, e.g. for the whole catalogue.
    describe(predefinedPizza, productsById, componentTypes) {
        const components = [];

        for (const componentId of
            predefinedPizza.defaultPizzaConfiguration.components) {
            const product = productsById.get(componentId) ?? null;

            const type = componentTypes.find(
                componentType =>
                    componentType.code === product?.pizzaComponentTypeCode
            ) ?? null;

            components.push({
                productId: componentId,
                name: product?.name ?? null,
                active: product?.active ?? false,
                pizzaComponentType: type && {
                    code: type.code,
                    name: type.name,
                    assemblyOrder: type.assemblyOrder
                }
            });
        }

        components.sort((a, b) =>
            (a.pizzaComponentType?.assemblyOrder ?? Infinity) -
            (b.pizzaComponentType?.assemblyOrder ?? Infinity)
        );

        return {
            predefinedPizzaId: predefinedPizza.id,
            name: predefinedPizza.name,
            components
        };
    }
}

module.exports = GetDefaultPizzaConfigurationService;
