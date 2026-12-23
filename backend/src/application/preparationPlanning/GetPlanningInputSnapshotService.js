'use strict';

const NotFoundError = require('../errors/NotFoundError');

// AI07: the planning service reads a captured snapshot by its id.
class GetPlanningInputSnapshotService {
    constructor({ planningInputSnapshotRepository }) {
        this.planningInputSnapshotRepository = planningInputSnapshotRepository;
    }

    async execute(snapshotId) {
        const snapshot = await this.planningInputSnapshotRepository.findById(snapshotId);

        if (!snapshot) {
            throw new NotFoundError(`O snapshot de planeamento ${snapshotId} não existe.`);
        }

        return snapshot.toContract();
    }
}

module.exports = GetPlanningInputSnapshotService;
