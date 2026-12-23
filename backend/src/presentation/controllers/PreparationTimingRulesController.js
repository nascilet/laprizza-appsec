'use strict';

class PreparationTimingRulesController {
    constructor({
        getPreparationTimingRulesService,
        createPreparationTimingRulesService,
        activatePreparationTimingRulesService
    }) {
        this.getPreparationTimingRulesService = getPreparationTimingRulesService;
        this.createPreparationTimingRulesService = createPreparationTimingRulesService;
        this.activatePreparationTimingRulesService = activatePreparationTimingRulesService;

        this.list = this.list.bind(this);
        this.get = this.get.bind(this);
        this.create = this.create.bind(this);
        this.activate = this.activate.bind(this);
    }

    async list(req, res, next) {
        try {
            return res.status(200).json(await this.getPreparationTimingRulesService.list());
        } catch (error) {
            return next(error);
        }
    }

    async get(req, res, next) {
        try {
            return res.status(200).json(await this.getPreparationTimingRulesService.execute(req.params.version));
        } catch (error) {
            return next(error);
        }
    }

    async create(req, res, next) {
        try {
            const rules = await this.createPreparationTimingRulesService.execute(req.body, { userId: req.auth.userId });

            return res.status(201).json(rules);
        } catch (error) {
            return next(error);
        }
    }

    async activate(req, res, next) {
        try {
            return res.status(200).json(await this.activatePreparationTimingRulesService.execute(req.params.version));
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = PreparationTimingRulesController;
