const NotFoundError = require('../errors/NotFoundError');

class RemoveComponentSizeConfigurationService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(productId, pizzaSizeCode) {
        const product = await this.productRepository.findById(productId);

        if (!product) {
            throw new NotFoundError('Product not found.');
        }

        if (!product.removeComponentSizeConfiguration(pizzaSizeCode)) {
            throw new NotFoundError(
                'Component size configuration not found.'
            );
        }

        await this.productRepository.update(product);
    }
}

module.exports = RemoveComponentSizeConfigurationService;