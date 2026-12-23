class PlanningController {
    constructor({ calculateBomService, calculateRequirementsService }) {
        this.calculateBomService = calculateBomService;
        this.calculateRequirementsService = calculateRequirementsService;

        this.calculateBom = this.calculateBom.bind(this);
        this.calculateRequirements = this.calculateRequirements.bind(this);
    }

    async calculateBom(req, res) {
        const result = await this.calculateBomService.execute(req.body);

        return res.status(200).json(result);
    }

    async calculateRequirements(req, res) {
        const result = await this.calculateRequirementsService.execute(req.body);

        return res.status(200).json(result);
    }
}

module.exports = PlanningController;
