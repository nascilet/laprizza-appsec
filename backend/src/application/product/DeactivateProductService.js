
const NotFoundError = require('../errors/NotFoundError');

class DeactivateProductService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(id) {
        const existingProduct =
            await this.productRepository.findById(id);

        if (!existingProduct) {
            throw new NotFoundError('Product not found.');
        }

        if (!existingProduct.active) {
            return existingProduct;
        }

        const product = existingProduct;

        product.deactivate();

        return this.productRepository.update(product);
    }
}

module.exports = DeactivateProductService;
