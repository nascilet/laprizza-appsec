const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');
const productImageUrl = require('./productImageUrl');
const { productThumbnailUrl, THUMBNAIL_WIDTH } = require('./productImageUrl');

const ALLOWED_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

// Sets or replaces the picture of a product (Manager only). Only sellable
// products have a picture: it is shown in the catalogue. A thumbnail is made
// at the same time for lists, where the full picture would be far too heavy.
class UploadProductImageService {
    constructor(productRepository, productImageRepository, imageResizer = null) {
        this.productRepository = productRepository;
        this.productImageRepository = productImageRepository;
        this.imageResizer = imageResizer;
    }

    async execute(productId, { contentType, data }) {
        if (!ALLOWED_CONTENT_TYPES.includes(contentType) || !Buffer.isBuffer(data) || data.length === 0) {
            throw new ValidationError('The image must be a PNG, JPEG or WebP file.');
        }

        const product = await this.productRepository.findById(productId);

        if (!product) {
            throw new NotFoundError('Product not found.');
        }

        if (!product.isSellable) {
            throw new ValidationError('Only sellable products can have an image.');
        }

        const thumbnail = await this.thumbnailOf(data);
        const saved = await this.productImageRepository.save(productId, { contentType, data, thumbnail });

        return {
            productId,
            imageUrl: productImageUrl(productId, saved.updatedAt),
            thumbnailUrl: productThumbnailUrl(productId, saved.updatedAt)
        };
    }

    // A file that looks like an image but cannot be read is refused.
    async thumbnailOf(data) {
        if (!this.imageResizer) {
            return null;
        }

        try {
            return await this.imageResizer.thumbnail(data, { width: THUMBNAIL_WIDTH });
        } catch {
            throw new ValidationError('The image could not be read.');
        }
    }
}

UploadProductImageService.ALLOWED_CONTENT_TYPES = ALLOWED_CONTENT_TYPES;

module.exports = UploadProductImageService;
