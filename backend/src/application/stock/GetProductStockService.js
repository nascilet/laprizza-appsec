
const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');

class GetProductStockService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(productId) {
        if (
            typeof productId !== 'string' ||
            !productId.trim()
        ) {
            throw new ValidationError(
                'Invalid product identifier.'
            );
        }

        const product =
            await this.productRepository.findById(
                productId.trim()
            );

        if (!product) {
            throw new NotFoundError(
                'Product not found.'
            );
        }

        if (product.stockInformation === null) {
            throw new ValidationError(
                'Product is not subject to stock control.'
            );
        }

        return {
            productId: product.id,
            productName: product.name,
            stockUnits:
                product.stockInformation.stockUnits.value,
            measurementUnit: product.measurementUnit
        };
    }
}

module.exports = GetProductStockService;
