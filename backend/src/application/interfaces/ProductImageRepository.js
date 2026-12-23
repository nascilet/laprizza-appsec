
class ProductImageRepository {
    // Creates or replaces the image of a product, with its thumbnail
    // ({ contentType, data }) when given; returns { productId, contentType, updatedAt }.
    async save(productId, image) {
        throw new Error('Not implemented.');
    }

    // Returns { productId, contentType, data, updatedAt } or null.
    async findByProductId(productId) {
        throw new Error('Not implemented.');
    }

    // Returns { productId, contentType, data, updatedAt } of the thumbnail, or null.
    async findThumbnailByProductId(productId) {
        throw new Error('Not implemented.');
    }

    // Stores the thumbnail of an existing image without changing its version.
    async saveThumbnail(productId, thumbnail) {
        throw new Error('Not implemented.');
    }

    // Returns a Map of productId -> updatedAt for the products that have an image.
    async findVersions(productIds) {
        throw new Error('Not implemented.');
    }

    // Returns true when an image was removed.
    async deleteByProductId(productId) {
        throw new Error('Not implemented.');
    }
}

module.exports = ProductImageRepository;
