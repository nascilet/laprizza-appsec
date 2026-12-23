const SupplierRepository =
    require('../../../application/interfaces/SupplierRepository');
const Supplier = require('../../../domain/supplier/Supplier');

const SupplierModel = require('../models/SupplierModel');
const SupplierScenarioModel = require('../models/SupplierScenarioModel');

const { withDuplicateKeyAsConflict } = require('../duplicateKey');

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class MongoSupplierRepository extends SupplierRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        return new Supplier({
            id: document._id,
            name: document.name ?? null
        });
    }

    async findById(id) {
        if (typeof id !== 'string' || !id.trim()) {
            return null;
        }

        return this.toDomain(await SupplierModel.findById(id.trim()).lean());
    }

    async findByIds(ids) {
        const documents = await SupplierModel
            .find({ _id: { $in: [...new Set(ids)] } })
            .lean();

        return documents.map(document => this.toDomain(document));
    }

    async search({ text } = {}) {
        const filter = text
            ? {
                $or: [
                    { _id: { $regex: escapeRegex(text), $options: 'i' } },
                    { name: { $regex: escapeRegex(text), $options: 'i' } }
                ]
            }
            : {};

        const documents = await SupplierModel.find(filter).sort({ _id: 1 }).lean();

        return documents.map(document => this.toDomain(document));
    }

    async create(supplier) {
        const document = await withDuplicateKeyAsConflict(
            () => SupplierModel.create({ _id: supplier.id, name: supplier.name }),
            `Já existe um fornecedor com o identificador '${supplier.id}'.`
        );

        return this.toDomain(document.toObject());
    }

    async update(supplier) {
        const document = await SupplierModel.findByIdAndUpdate(
            supplier.id,
            { $set: { name: supplier.name } },
            { new: true, runValidators: true }
        ).lean();

        return this.toDomain(document);
    }

    async upsertMany(suppliers, transaction = null) {
        if (suppliers.length === 0) {
            return;
        }

        await SupplierModel.bulkWrite(
            suppliers.map(supplier => ({
                updateOne: {
                    filter: { _id: supplier.id },
                    update: supplier.name === null
                        ? { $setOnInsert: { name: null } }
                        : { $set: { name: supplier.name } },
                    upsert: true
                }
            })),
            { session: transaction }
        );
    }

    async deleteById(id) {
        return SupplierModel.findByIdAndDelete(id).lean();
    }

    async isReferenced(id) {
        const count = await SupplierScenarioModel.countDocuments(
            { supplierIds: id },
            { limit: 1 }
        );

        return count > 0;
    }
}

module.exports = MongoSupplierRepository;
