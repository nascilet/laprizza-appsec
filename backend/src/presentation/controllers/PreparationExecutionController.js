'use strict';

class PreparationExecutionController {
    constructor({ startPreparationExecutionService, getPreparationExecutionService, recordActivityProgressService }) {
        this.startPreparationExecutionService = startPreparationExecutionService;
        this.getPreparationExecutionService = getPreparationExecutionService;
        this.recordActivityProgressService = recordActivityProgressService;

        this.start = this.start.bind(this);
        this.get = this.get.bind(this);
        this.recordActivityEvent = this.recordActivityEvent.bind(this);
    }

    async start(req, res, next) {
        try {
            const { workItemId, assemblyResourceId, ovenResourceId, ovenSlot, reason } = req.body;
            const execution = await this.startPreparationExecutionService.execute({
                workItemId,
                assemblyResourceId,
                ovenResourceId: ovenResourceId ?? null,
                ovenSlot: ovenSlot ?? null,
                reason: reason ?? null,
                actor: req.auth.userId
            });

            return res.status(201).json(execution);
        } catch (error) {
            return next(error);
        }
    }

    async get(req, res, next) {
        try {
            return res.status(200).json(await this.getPreparationExecutionService.execute(req.params.executionId));
        } catch (error) {
            return next(error);
        }
    }

    async recordActivityEvent(req, res, next) {
        try {
            const { operationId, type, version, occurredAt, resourceId, ovenSlot, reason, source } = req.body;
            const { execution, replayed } = await this.recordActivityProgressService.execute({
                executionId: req.params.executionId,
                activity: req.params.activity.toUpperCase(),
                type,
                operationId,
                version,
                occurredAt: occurredAt ?? null,
                resourceId: resourceId ?? null,
                ovenSlot: ovenSlot ?? null,
                reason: reason ?? null,
                source,
                actor: req.auth.userId
            });

            return res.status(replayed ? 200 : 201).json(execution);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = PreparationExecutionController;