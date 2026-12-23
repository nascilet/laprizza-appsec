'use strict';

// BCK14: saved, active and superseded preparation plans (ADR-0034). The
// proposal itself is created by POST /api/planning/schedules (AI07).
class PreparationPlanController {
    constructor({
        getPreparationPlansService,
        savePreparationPlanService,
        activatePreparationPlanService,
        getMissingWorkService,
        getPlanImpactService,
        requestPlanRevisionService,
        getPlanInputsService
    }) {
        this.getPreparationPlansService = getPreparationPlansService;
        this.savePreparationPlanService = savePreparationPlanService;
        this.activatePreparationPlanService = activatePreparationPlanService;
        this.getMissingWorkService = getMissingWorkService;
        this.getPlanImpactService = getPlanImpactService;
        this.requestPlanRevisionService = requestPlanRevisionService;
        this.getPlanInputsService = getPlanInputsService;

        this.list = this.list.bind(this);
        this.get = this.get.bind(this);
        this.getActive = this.getActive.bind(this);
        this.save = this.save.bind(this);
        this.activate = this.activate.bind(this);
        this.missingWork = this.missingWork.bind(this);
        this.impact = this.impact.bind(this);
        this.revise = this.revise.bind(this);
        this.inputs = this.inputs.bind(this);
    }

    async list(req, res, next) {
        try {
            const { status, from, to, limit } = req.query;
            const plans = await this.getPreparationPlansService.list({
                status: status ?? null,
                from: from ? new Date(from) : null,
                to: to ? new Date(to) : null,
                limit: limit ? Number(limit) : 50
            });

            return res.status(200).json(plans);
        } catch (error) {
            return next(error);
        }
    }

    async get(req, res, next) {
        try {
            return res.status(200).json(await this.getPreparationPlansService.get(req.params.planId));
        } catch (error) {
            return next(error);
        }
    }

    async getActive(req, res, next) {
        try {
            return res.status(200).json(await this.getPreparationPlansService.getActive());
        } catch (error) {
            return next(error);
        }
    }

    async save(req, res, next) {
        try {
            const plan = await this.savePreparationPlanService.execute({
                planId: req.params.planId,
                version: req.body.version,
                actor: req.auth.userId
            });

            return res.status(200).json(plan);
        } catch (error) {
            return next(error);
        }
    }

    async activate(req, res, next) {
        try {
            const plan = await this.activatePreparationPlanService.execute({
                planId: req.params.planId,
                version: req.body.version,
                actor: req.auth.userId,
                supersedes: req.body.supersedes,
                reason: req.body.reason ?? null
            });

            return res.status(200).json(plan);
        } catch (error) {
            return next(error);
        }
    }

    // BCK15
    async missingWork(req, res, next) {
        try {
            return res.status(200).json(await this.getMissingWorkService.execute());
        } catch (error) {
            return next(error);
        }
    }

    async impact(req, res, next) {
        try {
            return res.status(200).json(await this.getPlanImpactService.execute(req.params.planId));
        } catch (error) {
            return next(error);
        }
    }

    // WEB11
    async inputs(req, res, next) {
        try {
            return res.status(200).json(await this.getPlanInputsService.execute(req.params.planId));
        } catch (error) {
            return next(error);
        }
    }

    async revise(req, res, next) {
        try {
            const { horizonSeconds, algorithm, computationBudget } = req.body;
            const proposal = await this.requestPlanRevisionService.execute({
                planId: req.params.planId,
                horizonSeconds,
                algorithm,
                computationBudget: computationBudget ?? null
            });

            return res.status(200).json(proposal);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = PreparationPlanController;
