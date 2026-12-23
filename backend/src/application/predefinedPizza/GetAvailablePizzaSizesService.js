const findPredefinedPizza = require('./findPredefinedPizza');
const calculatePizzaPrice = require('../../domain/product/calculatePizzaPrice');

// Why a component prevents a pizza size from being offered (domain rule 4.5).
const UNAVAILABILITY_REASONS = Object.freeze({
    MISSING: 'COMPONENT_MISSING',
    INACTIVE: 'COMPONENT_INACTIVE',
    NOT_CONFIGURED: 'SIZE_NOT_CONFIGURED',
    INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK'
});

// A size is available when every component is active, has a Component Size
// Configuration for it (BCK08) and, if stock-controlled, enough stock.
// Derived on each request, so it reflects the current state. Unavailable
// sizes carry the components that block them, so the Manager knows what to fix.
class GetAvailablePizzaSizesService {
    constructor(productRepository, pizzaSizeRepository) {
        this.productRepository = productRepository;
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute(id) {
        const predefinedPizza =
            await findPredefinedPizza(this.productRepository, id);

        const [components, pizzaSizes] = await Promise.all([
            this.productRepository.findByIds(
                predefinedPizza.defaultPizzaConfiguration.components
            ),
            this.pizzaSizeRepository.search()
        ]);

        return this.evaluate(
            predefinedPizza,
            new Map(components.map(component => [component.id, component])),
            pizzaSizes
        );
    }

    // Same rules on products already loaded, e.g. for the whole catalogue.
    evaluate(predefinedPizza, productsById, pizzaSizes) {
        const components = predefinedPizza.defaultPizzaConfiguration.components
            .map(id => ({ id, product: productsById.get(id) ?? null }));

        const availablePizzaSizes = [];
        const unavailablePizzaSizes = [];

        for (const pizzaSize of pizzaSizes) {
            const problems = components
                .map(component => this.problemIn(component, pizzaSize.code))
                .filter(problem => problem !== null);

            if (problems.length === 0) {
                availablePizzaSizes.push(pizzaSize);
            } else {
                unavailablePizzaSizes.push({ pizzaSize, problems });
            }
        }

        return {
            predefinedPizzaId: predefinedPizza.id,
            availablePizzaSizes,
            unavailablePizzaSizes,
            priceOf: pizzaSizeCode => calculatePizzaPrice(
                components.map(component => component.product),
                pizzaSizeCode
            )
        };
    }

    problemIn({ id, product }, pizzaSizeCode) {
        const problem = reason => ({
            componentId: id,
            componentName: product?.name ?? null,
            reason
        });

        if (!product) {
            return problem(UNAVAILABILITY_REASONS.MISSING);
        }

        if (!product.active) {
            return problem(UNAVAILABILITY_REASONS.INACTIVE);
        }

        const configuration =
            product.findComponentSizeConfiguration(pizzaSizeCode);

        if (!configuration) {
            return problem(UNAVAILABILITY_REASONS.NOT_CONFIGURED);
        }

        if (
            product.stockInformation !== null &&
            product.stockInformation.stockUnits.value <
                configuration.stockUnitsConsumed.value
        ) {
            return problem(UNAVAILABILITY_REASONS.INSUFFICIENT_STOCK);
        }

        return null;
    }
}

GetAvailablePizzaSizesService.UNAVAILABILITY_REASONS = UNAVAILABILITY_REASONS;

module.exports = GetAvailablePizzaSizesService;
