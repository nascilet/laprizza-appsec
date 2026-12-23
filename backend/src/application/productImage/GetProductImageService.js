const NotFoundError = require('../errors/NotFoundError');

// Returns the picture of a product, shown in the public catalogue.
class GetProductImageService {
    constructor(productImageRepository) {
        this.productImageRepository = productImageRepository;
    }

    async execute(productId) {
        const image = await this.productImageRepository.findByProductId(productId);

        if (!image) {
            throw new NotFoundError('Product image not found.');
        }

        return image;
    }
}

module.exports = GetProductImageService;
