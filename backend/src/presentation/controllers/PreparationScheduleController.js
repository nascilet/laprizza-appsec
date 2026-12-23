'use strict';

// AI07: proposed pizza schedules for the Manager, and the planning input
// snapshots read by the planning service.
class PreparationScheduleController {
    constructor({ requestPreparationScheduleService, getPlanningInputSnapshotService }) {
        this.requestPreparationScheduleService = requestPreparationScheduleService;
        this.getPlanningInputSnapshotService = getPlanningInputSnapshotService;

        this.request = this.request.bind(this);
        this.scheduleInputs = this.scheduleInputs.bind(this);
    }

    async request(req, res, next) {
        try {
            const proposal = await this.requestPreparationScheduleService.execute(req.body);

            return res.status(200).json(proposal);
        } catch (error) {
            return next(error);
        }
    }

    async scheduleInputs(req, res, next) {
        try {
            const snapshot = await this.getPlanningInputSnapshotService.execute(req.params.snapshotId);

            return res.status(200).json(snapshot);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = PreparationScheduleController;
