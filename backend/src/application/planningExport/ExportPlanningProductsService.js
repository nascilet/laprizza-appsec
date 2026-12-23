const listProducts = require('./listProducts');

const PRODUCT_KINDS = Object.freeze({
    PIZZA_COMPONENT: 'PIZZA_COMPONENT',
    DIRECTLY_SOLD: 'DIRECTLY_SOLD'
});

// A product is always sellable, a pizza component, or both (Product rules).
function kindOf(product) {
    return product.isPizzaComponent
        ? PRODUCT_KINDS.PIZZA_COMPONENT
        : PRODUCT_KINDS.DIRECTLY_SOLD;
}

// WEB07: products relevant for planning, i.e. the active stock-controlled
// ones (pizza components and directly sold products). The selling price is
// optional (pizza components have none) and never excludes a product.
class ExportPlanningProductsService {
    static get PRODUCT_KINDS() {
        return PRODUCT_KINDS;
    }

    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute() {
        const products = await listProducts(this.productRepository, {
            stockControlled: true,
            active: true
        });

        return {
            exportedAt: new Date().toISOString(),
            stockUnit: 'ABSTRACT',
            products: products.map(product => ({
                id: product.id,
                name: product.name,
                kind: kindOf(product),
                // INTERNAL (produced from a recipe), PURCHASED, or null while
                // undefined; suppliers are only needed for purchased products.
                productionMode: product.productionMode ?? null,
                stockUnits: product.stockInformation.stockUnits.value,
                sellingPrice: product.sellingInformation?.price ?? null,
                // Directly sold products: stock units consumed per sale.
                stockUnitsPerSale:
                    product.sellingInformation?.stockUnitsConsumed?.value ?? null
            }))
        };
    }
}

module.exports = ExportPlanningProductsService;
