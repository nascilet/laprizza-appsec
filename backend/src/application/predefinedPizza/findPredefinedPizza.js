const NotFoundError = require('../errors/NotFoundError');

// Other products are reported as not found.
async function findPredefinedPizza(productRepository, id) {
    const product = await productRepository.findById(id);

    if (!product || !product.isPredefinedPizza) {
        throw new NotFoundError('Predefined pizza not found.');
    }

    return product;
}

module.exports = findPredefinedPizza;
