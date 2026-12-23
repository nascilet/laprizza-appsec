const PlanningInputSnapshotRepository = require(
    '../../../application/interfaces/PlanningInputSnapshotRepository'
);
const PlanningInputSnapshot = require('../../../domain/preparationPlanning/PlanningInputSnapshot');
const PlanningInputSnapshotModel = require('../models/PlanningInputSnapshotModel');

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new PlanningInputSnapshot({ id: document._id, capturedAt: document.capturedAt, content: document.content });
}

// Snapshots are only inserted and read: there is no update operation.
class MongoPlanningInputSnapshotRepository extends PlanningInputSnapshotRepository {
    async create(snapshot) {
        await PlanningInputSnapshotModel.create({
            _id: snapshot.id,
            capturedAt: snapshot.capturedAt,
            content: snapshot.toContract()
        });

        return snapshot;
    }

    async findById(id) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await PlanningInputSnapshotModel.findById(id).lean());
    }
}

module.exports = MongoPlanningInputSnapshotRepository;
