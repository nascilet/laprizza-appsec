'use strict';

function dateOrNull(value) {
    return value ? new Date(value) : null;
}

class KitchenResourceController {
    constructor({
        getKitchenResourcesService,
        recordResourceAvailabilityChangeService,
        revokeResourceAvailabilityChangeService,
        getPreparationDefinitionsService
    }) {
        this.getKitchenResourcesService = getKitchenResourcesService;
        this.recordResourceAvailabilityChangeService = recordResourceAvailabilityChangeService;
        this.revokeResourceAvailabilityChangeService = revokeResourceAvailabilityChangeService;
        this.getPreparationDefinitionsService = getPreparationDefinitionsService;

        this.list = this.list.bind(this);
        this.recordChange = this.recordChange.bind(this);
        this.revokeChange = this.revokeChange.bind(this);
        this.preparationDefinitions = this.preparationDefinitions.bind(this);
    }

    async list(req, res, next) {
        try {
            const { from, to, includeRevoked } = req.query;
            const result = await this.getKitchenResourcesService.execute({
                ...(from ? { from: new Date(from) } : {}),
                to: dateOrNull(to),
                includeRevoked: includeRevoked === 'true'
            });

            return res.status(200).json(result);
        } catch (error) {
            return next(error);
        }
    }

    async recordChange(req, res, next) {
        try {
            const change = await this.recordResourceAvailabilityChangeService.execute(
                {
                    resourceId: req.params.resourceId,
                    from: req.body.from,
                    to: req.body.to ?? null,
                    unavailableSlots: req.body.unavailableSlots ?? null,
                    reason: req.body.reason
                },
                { userId: req.auth.userId }
            );

            return res.status(201).json(change);
        } catch (error) {
            return next(error);
        }
    }

    async revokeChange(req, res, next) {
        try {
            const change = await this.revokeResourceAvailabilityChangeService.execute(
                req.params.changeId,
                { reason: req.body.reason },
                { userId: req.auth.userId }
            );

            return res.status(200).json(change);
        } catch (error) {
            return next(error);
        }
    }

    // Planning service dataset (AI07, AI08).
    async preparationDefinitions(req, res, next) {
        try {
            const { from, to } = req.query;
            const result = await this.getPreparationDefinitionsService.execute({
                ...(from ? { from: new Date(from) } : {}),
                to: dateOrNull(to)
            });

            return res.status(200).json(result);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = KitchenResourceController;
