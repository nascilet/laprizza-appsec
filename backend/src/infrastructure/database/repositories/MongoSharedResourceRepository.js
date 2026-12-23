
'use strict';

const SharedResourceRepository = require(
    '../../../application/interfaces/SharedResourceRepository'
);

const SharedResourceModel = require(
    '../models/SharedResourceModel'
);

class MongoSharedResourceRepository extends SharedResourceRepository {

    toData(document) {
        if (!document) {
            return null;
        }

        const data = document.toObject
            ? document.toObject()
            : document;

        return {
            resourceId: data.resourceId,
            originalName: data.originalName,
            storedName: data.storedName,
            category: data.category,
            mimeType: data.mimeType,
            size: data.size,
            uploadedBy: data.uploadedBy,
            createdAt: data.createdAt
        };
    }

    async create(resource) {
        const document = await SharedResourceModel.create({
            resourceId: resource.resourceId,
            originalName: resource.originalName,
            storedName: resource.storedName,
            category: resource.category,
            mimeType: resource.mimeType,
            size: resource.size,
            uploadedBy: resource.uploadedBy
        });

        return this.toData(document);
    }

    async findAll() {
        const documents = await SharedResourceModel
            .find({})
            .sort({ createdAt: -1, _id: -1 })
            .exec();

        return documents.map(
            document => this.toData(document)
        );
    }

    async findById(resourceId) {
        const document = await SharedResourceModel.findOne({
            resourceId
        });

        return this.toData(document);
    }

    async delete(resourceId) {
        const document =
            await SharedResourceModel.findOneAndDelete({
                resourceId
            });

        return this.toData(document);
    }
}

module.exports = MongoSharedResourceRepository;
