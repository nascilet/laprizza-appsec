const ProductImageRepository = require('../../../application/interfaces/ProductImageRepository');
const ProductImageModel = require('../models/ProductImageModel');

class MongoProductImageRepository extends ProductImageRepository {
    async save(productId, { contentType, data, thumbnail = null }) {
        const update = thumbnail
            ? { $set: { contentType, data, thumbnail } }
            : { $set: { contentType, data }, $unset: { thumbnail: 1 } };

        const document = await ProductImageModel.findOneAndUpdate(
            { productId },
            update,
            { new: true, upsert: true, runValidators: true }
        );

        return {
            productId: document.productId,
            contentType: document.contentType,
            updatedAt: document.updatedAt
        };
    }

    async findByProductId(productId) {
        const document = await ProductImageModel.findOne({ productId }, { thumbnail: 0 }).lean();

        if (!document) {
            return null;
        }

        return {
            productId: document.productId,
            contentType: document.contentType,
            data: Buffer.from(document.data.buffer ?? document.data),
            updatedAt: document.updatedAt
        };
    }

    async findThumbnailByProductId(productId) {
        const document = await ProductImageModel
            .findOne({ productId, 'thumbnail.data': { $exists: true } }, { productId: 1, thumbnail: 1, updatedAt: 1 })
            .lean();

        if (!document) {
            return null;
        }

        return {
            productId: document.productId,
            contentType: document.thumbnail.contentType,
            data: Buffer.from(document.thumbnail.data.buffer ?? document.thumbnail.data),
            updatedAt: document.updatedAt
        };
    }

    // The image keeps its version (updatedAt): its address must not change.
    async saveThumbnail(productId, thumbnail) {
        await ProductImageModel.updateOne(
            { productId },
            { $set: { thumbnail } },
            { timestamps: false }
        );
    }

    async findVersions(productIds) {
        const documents = await ProductImageModel
            .find({ productId: { $in: productIds } }, { productId: 1, updatedAt: 1 })
            .lean();

        return new Map(documents.map(document => [document.productId, document.updatedAt]));
    }

    async deleteByProductId(productId) {
        const result = await ProductImageModel.deleteOne({ productId });

        return result.deletedCount > 0;
    }
}

module.exports = MongoProductImageRepository;
