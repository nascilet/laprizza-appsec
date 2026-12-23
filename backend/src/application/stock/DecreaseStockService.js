
const ValidationError = require('../errors/ValidationError');

class DecreaseStockService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(productId, quantity) {
        if (
            typeof productId !== 'string' ||
            !productId.trim()
        ) {
            throw new ValidationError(
                'Invalid product identifier.'
            );
        }

        if (
            !Number.isSafeInteger(quantity) ||
            quantity <= 0
        ) {
            throw new ValidationError(
                'Stock decrease quantity must be a positive safe integer.'
            );
        }

        const product =
            await this.productRepository.adjustStock(
                productId.trim(),
                -quantity
            );

        return {
            productId: product.id,
            productName: product.name,
            stockUnits:
                product.stockInformation.stockUnits.value,
            measurementUnit: product.measurementUnit
        };
    }
}

module.exports = DecreaseStockService;
