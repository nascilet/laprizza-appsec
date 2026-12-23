
const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');

class GetProductByIdService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(id) {
        if (typeof id !== 'string' || !id.trim()) {
            throw new ValidationError(
                'Invalid product identifier.'
            );
        }

        const product = await this.productRepository.findById(id);

        if (!product) {
            throw new NotFoundError('Product not found.');
        }

        return product;
    }
}

module.exports = GetProductByIdService;
