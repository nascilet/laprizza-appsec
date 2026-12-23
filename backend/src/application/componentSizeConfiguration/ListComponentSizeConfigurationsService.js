const NotFoundError = require('../errors/NotFoundError');

class ListComponentSizeConfigurationsService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(productId) {
        const product = await this.productRepository.findById(productId);

        if (!product) {
            throw new NotFoundError('Product not found.');
        }

        return product.componentSizeConfigurations;
    }
}

module.exports = ListComponentSizeConfigurationsService;