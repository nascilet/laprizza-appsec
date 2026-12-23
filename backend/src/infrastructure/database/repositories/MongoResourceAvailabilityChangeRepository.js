const ResourceAvailabilityChangeRepository = require(
    '../../../application/interfaces/ResourceAvailabilityChangeRepository'
);
const ResourceAvailabilityChange = require('../../../domain/kitchenResource/ResourceAvailabilityChange');
const ResourceAvailabilityChangeModel = require('../models/ResourceAvailabilityChangeModel');

function toDomain(document) {
    if (!document) {
        return null;
    }

    const { _id, ...state } = document;

    return new ResourceAvailabilityChange({ id: _id, ...state });
}

class MongoResourceAvailabilityChangeRepository extends ResourceAvailabilityChangeRepository {
    async create(change, transaction = null) {
        const { id, ...state } = change.toJSON();

        await ResourceAvailabilityChangeModel.create([{ _id: id, ...state }], { session: transaction });

        return change;
    }

    async save(change, transaction = null) {
        const { revokedAt, revokedBy, revocationReason } = change.toJSON();

        await ResourceAvailabilityChangeModel.updateOne(
            { _id: change.id },
            { $set: { revokedAt, revokedBy, revocationReason } },
            { session: transaction }
        );

        return change;
    }

    async findById(id) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await ResourceAvailabilityChangeModel.findById(id).lean());
    }

    async search({ kitchenConfigurationCode, from = null, to = null, includeRevoked = false } = {}) {
        const query = { kitchenConfigurationCode };

        if (!includeRevoked) {
            query.revokedAt = null;
        }

        if (to) {
            query.from = { $lt: to };
        }

        if (from) {
            query.$or = [{ to: null }, { to: { $gt: from } }];
        }

        const documents = await ResourceAvailabilityChangeModel.find(query).sort({ from: 1, _id: 1 }).lean();

        return documents.map(toDomain);
    }
}

module.exports = MongoResourceAvailabilityChangeRepository;
