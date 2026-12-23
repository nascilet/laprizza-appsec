const SupplierScenarioRepository =
    require('../../../application/interfaces/SupplierScenarioRepository');
const SupplierScenario = require('../../../domain/supplier/SupplierScenario');

const SupplierScenarioModel = require('../models/SupplierScenarioModel');

function isIdentifier(id) {
    return typeof id === 'string' && id.length > 0;
}

class MongoSupplierScenarioRepository extends SupplierScenarioRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        return new SupplierScenario({
            id: String(document._id),
            name: document.name,
            source: document.source,
            version: document.version,
            supplierIds: [...document.supplierIds],
            products: document.products.map(product => ({
                productId: product.productId,
                offers: product.offers.map(offer => ({
                    supplierId: offer.supplierId,
                    priceEur: offer.priceEur,
                    stockUnits: offer.stockUnits,
                    leadTimeDays: offer.leadTimeDays,
                    supplyLimit: offer.supplyLimit ?? null
                }))
            })),
            confirmedAt: document.confirmedAt,
            confirmedBy: document.confirmedBy
        });
    }

    toDocument(scenario) {
        const { id, ...data } = scenario.toData();

        return data;
    }

    async create(scenario, transaction = null) {
        const [document] = await SupplierScenarioModel.create(
            [{
                _id: scenario.id,
                ...this.toDocument(scenario)
            }],
            { session: transaction }
        );

        return this.toDomain(document.toObject());
    }

    async replace(scenario, expectedVersion, transaction = null) {
        // $set keeps createdAt; the version filter rejects concurrent revisions.
        const document = await SupplierScenarioModel.findOneAndUpdate(
            { _id: scenario.id, version: expectedVersion },
            { $set: this.toDocument(scenario) },
            { new: true, runValidators: true, session: transaction }
        ).lean();

        return this.toDomain(document);
    }

    async findById(id) {
        if (!isIdentifier(id)) {
            return null;
        }

        return this.toDomain(await SupplierScenarioModel.findById(id).lean());
    }

    async search({ name } = {}) {
        const filter = name
            ? { name: { $regex: String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
            : {};

        const documents = await SupplierScenarioModel
            .find(filter)
            .sort({ confirmedAt: -1 })
            .lean();

        return documents.map(document => this.toDomain(document));
    }

    async deleteById(id) {
        if (!isIdentifier(id)) {
            return null;
        }

        return SupplierScenarioModel.findByIdAndDelete(id).lean();
    }
}

module.exports = MongoSupplierScenarioRepository;
