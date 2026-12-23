const DomainValidationError = require('../errors/DomainValidationError');

// Always derived from the components, so it reflects their current prices.
function calculatePizzaPrice(components, pizzaSizeCode) {
    if (!Array.isArray(components) || components.length === 0) {
        throw new DomainValidationError(
            'A pizza must have at least one component to be priced.'
        );
    }

    let totalInCents = 0;

    for (const component of components) {
        const configuration =
            component.findComponentSizeConfiguration(pizzaSizeCode);

        if (!configuration) {
            throw new DomainValidationError(
                `Pizza component ${component.id} has no configuration for pizza size ${pizzaSizeCode}.`
            );
        }

        // Cents avoid floating-point rounding errors when adding prices.
        totalInCents += Math.round(configuration.price * 100);
    }

    return totalInCents / 100;
}

module.exports = calculatePizzaPrice;