const NotFoundError = require('../errors/NotFoundError');

class GetComponentSizeConfigurationService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(productId, pizzaSizeCode) {
        const product = await this.productRepository.findById(productId);

        if (!product) {
            throw new NotFoundError('Product not found.');
        }

        const configuration =
            product.findComponentSizeConfiguration(pizzaSizeCode);

        if (!configuration) {
            throw new NotFoundError(
                'Component size configuration not found.'
            );
        }

        return configuration;
    }
}

module.exports = GetComponentSizeConfigurationService;