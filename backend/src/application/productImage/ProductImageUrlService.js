const productImageUrl = require('./productImageUrl');
const { productThumbnailUrl } = require('./productImageUrl');

// Adds the image and thumbnail addresses (or null) to products sent to the client. A product
// that is no longer sellable keeps no visible picture.
class ProductImageUrlService {
    constructor(productImageRepository) {
        this.productImageRepository = productImageRepository;
    }

    async attach(products) {
        const versions = await this.productImageRepository.findVersions(
            products.map(product => product.id)
        );

        return products.map(product => {
            const visible = product.isSellable !== false && versions.has(product.id);

            return {
                ...product,
                imageUrl: visible ? productImageUrl(product.id, versions.get(product.id)) : null,
                thumbnailUrl: visible ? productThumbnailUrl(product.id, versions.get(product.id)) : null
            };
        });
    }

    async attachOne(product) {
        const [withImage] = await this.attach([product]);

        return withImage;
    }
}

module.exports = ProductImageUrlService;
