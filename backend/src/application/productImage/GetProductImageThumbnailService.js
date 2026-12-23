const NotFoundError = require('../errors/NotFoundError');

const { THUMBNAIL_WIDTH } = require('./productImageUrl');

// Returns the thumbnail of a product picture (WEB08). Pictures stored before
// thumbnails existed get theirs on the first request, which is then kept; if
// it cannot be made, the full picture is returned so the catalogue still shows.
class GetProductImageThumbnailService {
    constructor(productImageRepository, imageResizer = null) {
        this.productImageRepository = productImageRepository;
        this.imageResizer = imageResizer;
    }

    async execute(productId) {
        const stored = await this.productImageRepository.findThumbnailByProductId(productId);

        if (stored) {
            return stored;
        }

        const image = await this.productImageRepository.findByProductId(productId);

        if (!image) {
            throw new NotFoundError('Product image not found.');
        }

        if (!this.imageResizer) {
            return image;
        }

        try {
            const thumbnail = await this.imageResizer.thumbnail(image.data, { width: THUMBNAIL_WIDTH });
            await this.productImageRepository.saveThumbnail(productId, thumbnail);

            return { ...thumbnail, productId, updatedAt: image.updatedAt };
        } catch {
            return image;
        }
    }
}


module.exports = GetProductImageThumbnailService;
