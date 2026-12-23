const PreparationPlanRepository = require('../../../application/interfaces/PreparationPlanRepository');
const PreparationPlan = require('../../../domain/preparationPlanning/PreparationPlan');
const PreparationPlanModel = require('../models/PreparationPlanModel');
const saveVersioned = require('../versionedSave');

const MAX_LIMIT = 100;

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new PreparationPlan({
        id: document._id,
        status: document.status,
        snapshotId: document.snapshotId,
        simulation: document.simulation,
        result: document.result,
        proposedAt: document.proposedAt,
        expiresAt: document.expiresAt,
        savedBy: document.savedBy,
        savedAt: document.savedAt,
        activatedBy: document.activatedBy,
        activatedAt: document.activatedAt,
        supersedes: document.supersedes ?? [],
        supersededBy: document.supersededBy,
        supersededAt: document.supersededAt,
        revisionOf: document.revisionOf ?? null,
        amendment: document.amendment ?? null,
        version: document.version
    });
}

function lifecycleOf(plan) {
    return {
        status: plan.status,
        savedBy: plan.savedBy,
        savedAt: plan.savedAt,
        activatedBy: plan.activatedBy,
        activatedAt: plan.activatedAt,
        supersedes: plan.supersedes,
        supersededBy: plan.supersededBy,
        supersededAt: plan.supersededAt,
        amendment: plan.amendment
    };
}

class MongoPreparationPlanRepository extends PreparationPlanRepository {
    async create(plan, transaction = null) {
        await PreparationPlanModel.create(
            [{
                _id: plan.id,
                snapshotId: plan.snapshotId,
                simulation: plan.simulation,
                workItemIds: plan.workItemIds(),
                result: plan.result,
                proposedAt: plan.proposedAt,
                expiresAt: plan.expiresAt,
                revisionOf: plan.revisionOf,
                ...lifecycleOf(plan),
                version: plan.version
            }],
            { session: transaction }
        );

        return plan;
    }

    async findById(id, transaction = null) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await PreparationPlanModel.findById(id).session(transaction).lean());
    }

    async findActiveCovering(workItemIds, transaction = null) {
        const documents = await PreparationPlanModel
            .find({ status: 'ACTIVE', workItemIds: { $in: workItemIds } })
            .session(transaction)
            .lean();

        return documents.map(toDomain);
    }

    async findActive() {
        const documents = await PreparationPlanModel
            .find({ status: 'ACTIVE' })
            .sort({ activatedAt: -1 })
            .lean();

        return documents.map(toDomain);
    }

    async search({ status = null, from = null, to = null, limit = 50 } = {}) {
        const query = {};

        if (status) {
            query.status = status;
        }

        if (from || to) {
            query.proposedAt = {};

            if (from) {
                query.proposedAt.$gte = from;
            }

            if (to) {
                query.proposedAt.$lte = to;
            }
        }

        const documents = await PreparationPlanModel
            .find(query)
            .sort({ proposedAt: -1 })
            .limit(Math.min(Math.max(1, limit), MAX_LIMIT))
            .lean();

        return documents.map(toDomain);
    }

    // Returns the plan as stored, with its new version.
    async update(plan, transaction = null) {
        await saveVersioned(PreparationPlanModel, plan, lifecycleOf(plan), transaction);

        return toDomain({
            _id: plan.id,
            snapshotId: plan.snapshotId,
            simulation: plan.simulation,
            result: plan.result,
            proposedAt: plan.proposedAt,
            expiresAt: plan.expiresAt,
            ...lifecycleOf(plan),
            version: plan.version + 1
        });
    }
}

module.exports = MongoPreparationPlanRepository;
