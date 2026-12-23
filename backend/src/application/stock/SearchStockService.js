
const ValidationError = require('../errors/ValidationError');

class SearchStockService {
    constructor(searchProductsService) {
        this.searchProductsService =
            searchProductsService;
    }

    async execute(filters = {}) {
        if (
            filters === null ||
            typeof filters !== 'object' ||
            Array.isArray(filters)
        ) {
            throw new ValidationError(
                'Invalid stock search filters.'
            );
        }

        if (
            Object.prototype.hasOwnProperty.call(
                filters,
                'stockControlled'
            ) &&
            filters.stockControlled !== true &&
            filters.stockControlled !== 'true'
        ) {
            throw new ValidationError(
                'Stock search only supports stock-controlled products.'
            );
        }

        const products =
            await this.searchProductsService.execute({
                ...filters,
                stockControlled: true
            });

        return products.map(product => ({
            productId: product.id,
            productName: product.name,
            categoryCode: product.categoryCode,
            pizzaComponentTypeCode:
                product.pizzaComponentTypeCode,
            active: product.active,
            stockUnits:
                product.stockInformation.stockUnits.value,
            measurementUnit: product.measurementUnit
        }));
    }
}

module.exports = SearchStockService;
