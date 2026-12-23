const BomCalculationRepository = require('../../../application/interfaces/BomCalculationRepository');
const BomCalculation = require('../../../domain/bomCalculation/BomCalculation');
const BomCalculationModel = require('../models/BomCalculationModel');

// The planning datasets are only needed by the planning service (AI06).
const SUMMARY_FIELDS = '-result -inputs.planningDatasets';

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new BomCalculation({
        id: document._id,
        mode: document.mode,
        orders: document.orders,
        inputs: document.inputs,
        status: document.status,
        result: document.result ?? null,
        error: document.error ?? null,
        requestedBy: document.requestedBy ?? null,
        startedAt: document.startedAt,
        finishedAt: document.finishedAt ?? null,
        consumption: document.consumption ?? null
    });
}

class MongoBomCalculationRepository extends BomCalculationRepository {
    async create(calculation) {
        await BomCalculationModel.create({
            _id: calculation.id,
            mode: calculation.mode,
            orders: calculation.orders,
            orderIds: calculation.orderIds,
            status: calculation.status,
            inputs: calculation.inputs,
            requestedBy: calculation.requestedBy,
            startedAt: calculation.startedAt
        });

        return calculation;
    }

    async save(calculation) {
        const document = await BomCalculationModel.findByIdAndUpdate(
            calculation.id,
            {
                $set: {
                    status: calculation.status,
                    result: calculation.result,
                    error: calculation.error,
                    finishedAt: calculation.finishedAt
                }
            },
            { returnDocument: 'after' }
        ).lean();

        return toDomain(document);
    }

    async findById(id) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await BomCalculationModel.findById(id).lean());
    }

    async search() {
        const documents = await BomCalculationModel
            .find({})
            .select(SUMMARY_FIELDS)
            .sort({ startedAt: -1, _id: -1 })
            .lean();

        // Summaries need the withdrawals flag; it is computed from the result,
        // so the small result items are read separately.
        const results = new Map(
            (await BomCalculationModel
                .find({ _id: { $in: documents.map(document => document._id) } })
                .select('result.items')
                .lean())
                .map(document => [document._id, document.result])
        );

        return documents.map(document => toDomain({
            ...document,
            inputs: { ...document.inputs },
            result: results.get(document._id) ?? null
        }));
    }

    async claimConsumption(calculation) {
        const document = await BomCalculationModel.findOneAndUpdate(
            { _id: calculation.id, status: 'COMPLETED', mode: 'OPERATIONAL', consumption: null },
            { $set: { consumption: calculation.consumption } },
            { returnDocument: 'after' }
        ).lean();

        return document !== null;
    }

    async releaseConsumption(id) {
        await BomCalculationModel.updateOne({ _id: id }, { $set: { consumption: null } });
    }

    async findConfirmedByOrderIds(orderIds, excludeId) {
        return toDomain(await BomCalculationModel.findOne({
            _id: { $ne: excludeId },
            orderIds: { $in: orderIds },
            consumption: { $ne: null }
        }).lean());
    }
}

module.exports = MongoBomCalculationRepository;
