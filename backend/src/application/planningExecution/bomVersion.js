const crypto = require('node:crypto');

// Pizza default configurations, component size configurations, recipes and
// production modes: what defines the material requirements (domain 3.25).
function bomVersion(products) {
    const definitions = products
        .map(product => ({
            id: product.id,
            productionMode: product.productionMode ?? null,
            recipe: product.recipe,
            defaultPizzaConfiguration: product.defaultPizzaConfiguration,
            componentSizeConfigurations: product.componentSizeConfigurations
                .map(configuration => ({
                    pizzaSizeCode: configuration.pizzaSizeCode,
                    stockUnitsConsumed: configuration.stockUnitsConsumed?.value ?? null
                }))
                .sort((a, b) => a.pizzaSizeCode.localeCompare(b.pizzaSizeCode)),
            stockUnitsPerSale: product.sellingInformation?.stockUnitsConsumed?.value ?? null
        }))
        .sort((a, b) => a.id.localeCompare(b.id));

    return crypto
        .createHash('sha256')
        .update(JSON.stringify(definitions))
        .digest('hex');
}

module.exports = bomVersion;
