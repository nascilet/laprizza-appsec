const ProductionMode = require('../../domain/product/ProductionMode');

// AI02 / AI06: the planning datasets of one forecast execution, built from the
// actual back-end data in the format read by the Prolog planning service
// (knowledge_base.pl). Quantities are already in abstract stock units, so no
// conversion is needed; the measure of each item (itemUnits) identifies its
// stock unit. Prolog stays responsible for expanding the BOM.
//
//   pizza forecast      -> { type: 'pizza', product: pizzaId, size: pizzaSizeCode }
//   pizza for a size    -> assembly '<pizzaId>_<pizzaSizeCode>' of its default
//                          components, using their size configuration
//   directly sold item  -> { type: 'direct' }; when one sale consumes more than
//                          one stock unit, the sold item '<productId>:sale' is an
//                          assembly of that many units of the product
//   produced aggregate  -> assembly of its recipe (production mode INTERNAL)
//   purchased aggregate -> purchased (bought as a whole, never expanded)
//   other material      -> raw
//
// Products that are referenced but not available (inactive or deleted) are
// left undefined, so the planning service reports the missing information
// instead of planning with invented data.

function pizzaItemId(pizzaId, pizzaSizeCode) {
    return `${pizzaId}_${pizzaSizeCode}`;
}

function saleItemId(productId) {
    return `${productId}:sale`;
}

function stockUnitsPerSale(product) {
    return product?.sellingInformation?.stockUnitsConsumed?.value ?? null;
}

function sizeConsumption(component, pizzaSizeCode) {
    const configuration = component.componentSizeConfigurations
        .find(item => item.pizzaSizeCode === pizzaSizeCode);

    return configuration?.stockUnitsConsumed?.value ?? null;
}

function buildForecasts(entries, productsById) {
    return entries.map(entry => {
        if (entry.pizzaSizeCode) {
            return {
                type: 'pizza',
                date: entry.date,
                product: entry.productId,
                size: entry.pizzaSizeCode,
                quantity: entry.quantity,
                // AI01: the order a pizza line belongs to (BOM calculations).
                ...(entry.orderId ? { orderId: entry.orderId } : {})
            };
        }

        const perSale = stockUnitsPerSale(productsById.get(entry.productId));

        return {
            type: 'direct',
            date: entry.date,
            product: !productsById.has(entry.productId) || perSale === 1 ? entry.productId : saleItemId(entry.productId),
            quantity: entry.quantity
        };
    });
}

function buildBom(entries, productsById) {
    const definitions = new Map();
    const pending = [];

    const define = (itemId, definition) => {
        if (!definitions.has(itemId)) {
            definitions.set(itemId, definition);
            (definition.components ?? []).forEach(component => pending.push(component.itemId));
        }
    };

    for (const entry of entries) {
        // A line of an actual order (BCK12) carries the composition it was ordered with.
        if (entry.components) {
            define(pizzaItemId(entry.productId, entry.pizzaSizeCode), {
                type: 'assembly',
                itemId: pizzaItemId(entry.productId, entry.pizzaSizeCode),
                components: entry.components
                    .filter(component => component.quantity !== 0)
                    .map(component => ({ itemId: component.productId, quantity: component.quantity }))
            });

            continue;
        }

        const product = productsById.get(entry.productId);

        if (!product) {
            continue;
        }

        if (entry.pizzaSizeCode) {
            const components = (product.defaultPizzaConfiguration?.components ?? [])
                .map(componentId => {
                    const component = productsById.get(componentId);
                    const quantity = component ? sizeConsumption(component, entry.pizzaSizeCode) : null;
                    return { itemId: componentId, quantity };
                })
                .filter(component => component.quantity !== 0);

            // A component without a configuration for this size cannot be
            // planned: the pizza is left undefined (missing information).
            if (components.length > 0 && components.every(component => Number.isInteger(component.quantity))) {
                define(pizzaItemId(product.id, entry.pizzaSizeCode), {
                    type: 'assembly',
                    itemId: pizzaItemId(product.id, entry.pizzaSizeCode),
                    components
                });
            }

            continue;
        }

        const perSale = stockUnitsPerSale(product);
        if (perSale === null) {
            // The forecast references this item but there is no stock rule for it.
            // Leave it undefined so Prolog reports missing information.
            continue;
        }

        if (perSale === 1) {
            pending.push(product.id);
        } else {
            define(saleItemId(product.id), {
                type: 'assembly',
                itemId: saleItemId(product.id),
                components: [{ itemId: product.id, quantity: perSale }]
            });
        }
    }

    while (pending.length > 0) {
        const itemId = pending.shift();
        const product = productsById.get(itemId);

        if (definitions.has(itemId) || !product) {
            continue;
        }

        const recipe = product.recipe?.items ?? [];

        if (recipe.length > 0 && product.productionMode === ProductionMode.VALUES.INTERNAL) {
            define(itemId, {
                type: 'assembly',
                itemId,
                components: recipe.map(item => ({ itemId: item.productId, quantity: item.quantity }))
            });
        } else if (product.productionMode === ProductionMode.VALUES.PURCHASED) {
            define(itemId, { type: 'purchased', itemId });
        } else if (product.productionMode !== ProductionMode.VALUES.INTERNAL) {
            define(itemId, { type: 'raw', itemId });
        }
    }

    return [...definitions.values()];
}

function buildStock(products) {
    return products
        .filter(product => product.stockInformation !== null)
        .map(product => ({
            itemId: product.id,
            quantity: product.stockInformation.stockUnits.value
        }));
}

// Measure in which the stock units of each item are counted.
function buildItemUnits(products) {
    return products
        .filter(product => product.measurementUnit)
        .map(product => ({
            itemId: product.id,
            unit: product.measurementUnit.toLowerCase()
        }));
}

// forecast: the copy kept in the execution (entries with date, productId,
// pizzaSizeCode, quantity and, for BOM calculations, orderId and, for actual
// orders, components); products: active products; offers: planning offers of
// the confirmed supplier scenario.
function buildPlanningDatasets({ forecast, products, offers = [] }) {
    const productsById = new Map(products.map(product => [product.id, product]));
    const entries = (forecast.entries ?? []).filter(entry => {
        if (entry.quantity === 0) return false;

        const product = productsById.get(entry.productId);
        if (!product) return true;
        if (entry.pizzaSizeCode) {
            const components = product.defaultPizzaConfiguration?.components ?? [];
            return components.length === 0 || components.some(componentId => {
                const component = productsById.get(componentId);
                return !component || sizeConsumption(component, entry.pizzaSizeCode) !== 0;
            });
        }

        return product.stockInformation !== null && stockUnitsPerSale(product) !== 0;
    });

    return {
        forecasts: buildForecasts(entries, productsById),
        bom: buildBom(entries, productsById),
        stock: buildStock(products),
        deliveries: [],
        offers,
        itemUnits: buildItemUnits(products)
    };
}

module.exports = buildPlanningDatasets;
module.exports.pizzaItemId = pizzaItemId;
module.exports.saleItemId = saleItemId;
