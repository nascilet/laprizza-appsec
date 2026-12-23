// AI01: Bill of Materials calculations on the catalogue (Manager only).
class BomCalculationController {
    constructor({
        createBomCalculationService,
        getBomCalculationService,
        searchBomCalculationsService,
        confirmBomConsumptionService,
        listBomDemoScenariosService
    }) {
        this.createBomCalculationService = createBomCalculationService;
        this.getBomCalculationService = getBomCalculationService;
        this.searchBomCalculationsService = searchBomCalculationsService;
        this.confirmBomConsumptionService = confirmBomConsumptionService;
        this.listBomDemoScenariosService = listBomDemoScenariosService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.confirmConsumption = this.confirmConsumption.bind(this);
        this.listDemoScenarios = this.listDemoScenarios.bind(this);
    }

    async create(req, res) {
        const calculation = await this.createBomCalculationService.execute(
            req.body,
            { userId: req.auth?.userId ?? null }
        );

        return res
            .status(201)
            .location(`/api/bom-calculations/${calculation.id}`)
            .json(calculation.toJSON());
    }

    async list(req, res) {
        const calculations = await this.searchBomCalculationsService.execute();

        return res.status(200).json({
            count: calculations.length,
            calculations: calculations.map(calculation => calculation.toSummary())
        });
    }

    async getById(req, res) {
        const calculation = await this.getBomCalculationService.execute(req.params.id);

        return res.status(200).json(calculation.toJSON());
    }

    async confirmConsumption(req, res) {
        const calculation = await this.confirmBomConsumptionService.execute(
            req.params.id,
            { userId: req.auth?.userId ?? null }
        );

        return res.status(200).json(calculation.toJSON());
    }

    async listDemoScenarios(req, res) {
        const scenarios = await this.listBomDemoScenariosService.execute();

        return res.status(200).json({ count: scenarios.length, scenarios });
    }
}

module.exports = BomCalculationController;
