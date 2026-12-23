const Product = require('../../domain/product/Product');
const NotFoundError = require('../errors/NotFoundError');

class ActivateProductService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(id) {
        const existingProduct =
            await this.productRepository.findById(id);

        if (!existingProduct) {
            throw new NotFoundError('Product not found.');
        }

        if (existingProduct.active) {
            return existingProduct;
        }

        const product = new Product({
            ...existingProduct.toJSON(),
            id: existingProduct.id,
            defaultPizzaConfiguration:
                existingProduct.defaultPizzaConfiguration ?? null
        });

        product.activate();

        return this.productRepository.update(product);
    }
}

module.exports = ActivateProductService;
