const NotFoundError = require('../errors/NotFoundError');

// Removes the picture of a product (Manager only).
class DeleteProductImageService {
    constructor(productImageRepository) {
        this.productImageRepository = productImageRepository;
    }

    async execute(productId) {
        const deleted = await this.productImageRepository.deleteByProductId(productId);

        if (!deleted) {
            throw new NotFoundError('Product image not found.');
        }
    }
}

module.exports = DeleteProductImageService;
