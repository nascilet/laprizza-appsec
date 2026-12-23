const NotFoundError = require('../errors/NotFoundError');

class ConfigureComponentSizeService {
    constructor(productRepository, pizzaSizeRepository) {
        this.productRepository = productRepository;
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute(
        productId,
        pizzaSizeCode,
        { price, stockUnitsConsumed = null }
    ) {
        const product = await this.productRepository.findById(productId);

        if (!product) {
            throw new NotFoundError('Product not found.');
        }

        const pizzaSize = await this.pizzaSizeRepository.findById(pizzaSizeCode);

        if (!pizzaSize) {
            throw new NotFoundError('Pizza size not found.');
        }

        const { configuration, created } = product.configureComponentSize({
            pizzaSizeCode: pizzaSize.code,
            price,
            stockUnitsConsumed
        });

        await this.productRepository.update(product);

        return { configuration, created };
    }
}

module.exports = ConfigureComponentSizeService;