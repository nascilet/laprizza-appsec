
const mongoose = require('mongoose');

const KitchenConfigurationModel = require(
    '../models/KitchenConfigurationModel'
);
const KitchenConfigurationRevisionModel = require('../models/KitchenConfigurationRevisionModel');
const ConflictError = require('../../../application/errors/ConflictError');

const KitchenConfiguration = require(
    '../../../domain/kitchenConfiguration/KitchenConfiguration'
);

class MongoKitchenConfigurationRepository {

    toDomain(document) {
        if (!document) {
            return null;
        }

        const data = document.toObject
            ? document.toObject()
            : document;

        return KitchenConfiguration.restore({
            code: data._id.toString(),
            name: data.name,
            content: data.content,
            isActive: data.isActive,
            revision: data.revision ?? 1,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt
        });
    }

    async withTransaction(work) {
        const session = await mongoose.startSession();

        try {
            let result;
            await session.withTransaction(async () => {
                result = await work(session);
            });
            return result;
        } finally {
            await session.endSession();
        }
    }

    async saveRevision(code, revision, name, content, session) {
        await KitchenConfigurationRevisionModel.create([{
            _id: `${code}@${revision}`,
            code,
            revision,
            name,
            content,
            createdAt: new Date()
        }], { session });
    }

    // Revision numbers continue after a deleted configuration with the same code.
    async nextRevision(code, session) {
        const last = await KitchenConfigurationRevisionModel
            .findOne({ code })
            .sort({ revision: -1 })
            .session(session)
            .lean();

        return (last?.revision ?? 0) + 1;
    }

    async create(configuration) {
        await KitchenConfigurationRevisionModel.init();

        const savedDocument = await this.withTransaction(async session => {
            const revision = await this.nextRevision(configuration.code, session);
            const [document] = await KitchenConfigurationModel.create([{
                _id: configuration.code,
                name: configuration.name,
                content: configuration.content,
                isActive: configuration.isActive,
                revision
            }], { session });

            await this.saveRevision(configuration.code, revision, configuration.name, configuration.content, session);

            return document;
        });

        return this.toDomain(savedDocument);
    }

    async findRevision(code, revision) {
        const document = await KitchenConfigurationRevisionModel.findById(`${code}@${revision}`).lean();

        if (!document) {
            return null;
        }

        return KitchenConfiguration.restore({
            code: document.code,
            name: document.name,
            content: document.content,
            revision: document.revision,
            createdAt: document.createdAt,
            updatedAt: document.createdAt
        });
    }

    async findById(id) {
        if (!(typeof id === 'string' && id.length > 0)) {
            return null;
        }

        const document = await KitchenConfigurationModel.findById(id);

        return this.toDomain(document);
    }

    async findAll() {
        const documents = await KitchenConfigurationModel
            .find()
            .sort({ createdAt: -1 });

        return documents.map(document => this.toDomain(document));
    }

    async findActive() {
        const document = await KitchenConfigurationModel.findOne({
            isActive: true
        });

        return this.toDomain(document);
    }

    // Each change creates a new revision. With `expectedRevision`, a change
    // made since that revision was read is rejected (STALE_VERSION).
    async update(configuration, { expectedRevision = null } = {}) {
        if (!(typeof configuration.code === 'string' && configuration.code.length > 0)) {
            return null;
        }

        await KitchenConfigurationRevisionModel.init();

        const document = await this.withTransaction(async session => {
            const current = await KitchenConfigurationModel.findById(configuration.code).session(session);

            if (!current) {
                return null;
            }

            const currentRevision = current.revision ?? 1;

            if (expectedRevision !== null && expectedRevision !== currentRevision) {
                throw new ConflictError(
                    'A configuração foi alterada entretanto. Volte a carregá-la.',
                    'STALE_VERSION'
                );
            }

            // Configurations stored before revisions existed have no saved revision yet.
            const lastSaved = (await this.nextRevision(configuration.code, session)) - 1;
            const revision = Math.max(currentRevision, lastSaved) + 1;
            const updated = await KitchenConfigurationModel.findByIdAndUpdate(
                configuration.code,
                { $set: { name: configuration.name, content: configuration.content, revision } },
                { new: true, runValidators: true, session }
            );

            await this.saveRevision(configuration.code, revision, configuration.name, configuration.content, session);

            return updated;
        });

        return this.toDomain(document);
    }

    async activate(id) {
        if (!(typeof id === 'string' && id.length > 0)) {
            return null;
        }

        const session = await mongoose.startSession();

        try {
            const activatedDocument = await session.withTransaction(async () => {
                const target = await KitchenConfigurationModel
                    .findById(id)
                    .session(session);

                if (!target) {
                    return null;
                }

                await KitchenConfigurationModel.updateMany(
                    { isActive: true },
                    { $set: { isActive: false } },
                    { session }
                );

                return KitchenConfigurationModel
                    .findByIdAndUpdate(
                        id,
                        { $set: { isActive: true } },
                        {
                            new: true,
                            session,
                            runValidators: true
                        }
                    );
            });

            return this.toDomain(activatedDocument);

        } finally {
            await session.endSession();
        }
    }

    async deleteById(id) {
        if (!(typeof id === 'string' && id.length > 0)) {
            return { deleted: false, reason: 'NOT_FOUND' };
        }

        const deletedDocument = await KitchenConfigurationModel
            .findOneAndDelete({
                _id: id,
                isActive: false
            });

        if (deletedDocument) {
            return { deleted: true };
        }

        const existingDocument =
            await KitchenConfigurationModel.findById(id);

        if (!existingDocument) {
            return { deleted: false, reason: 'NOT_FOUND' };
        }

        return { deleted: false, reason: 'ACTIVE' };
    }
}

module.exports = MongoKitchenConfigurationRepository;
