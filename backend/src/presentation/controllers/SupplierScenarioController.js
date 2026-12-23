class SupplierScenarioController {
    constructor({
        previewSupplierScenarioService,
        createSupplierScenarioService,
        reviseSupplierScenarioService,
        getSupplierScenarioService,
        searchSupplierScenariosService,
        deleteSupplierScenarioService
    }) {
        this.previewSupplierScenarioService = previewSupplierScenarioService;
        this.createSupplierScenarioService = createSupplierScenarioService;
        this.reviseSupplierScenarioService = reviseSupplierScenarioService;
        this.getSupplierScenarioService = getSupplierScenarioService;
        this.searchSupplierScenariosService = searchSupplierScenariosService;
        this.deleteSupplierScenarioService = deleteSupplierScenarioService;

        this.preview = this.preview.bind(this);
        this.create = this.create.bind(this);
        this.revise = this.revise.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.delete = this.delete.bind(this);
    }

    async preview(req, res) {
        const preview = await this.previewSupplierScenarioService.execute(req.body.scenario);

        return res.status(200).json(preview);
    }

    async create(req, res) {
        const scenario = await this.createSupplierScenarioService.execute(
            req.body,
            { userId: req.auth.userId }
        );

        return res
            .status(201)
            .location(`/api/supplier-scenarios/${scenario.id}`)
            .json(scenario.toJSON());
    }

    async revise(req, res) {
        const scenario = await this.reviseSupplierScenarioService.execute(
            req.params.id,
            req.body,
            { userId: req.auth.userId }
        );

        return res.status(200).json(scenario.toJSON());
    }

    async list(req, res) {
        const scenarios = await this.searchSupplierScenariosService.execute({
            name: req.query.name
        });

        return res.status(200).json({
            count: scenarios.length,
            scenarios: scenarios.map(scenario => scenario.toJSON())
        });
    }

    async getById(req, res) {
        const scenario = await this.getSupplierScenarioService.execute(req.params.id);

        return res.status(200).json(scenario.toJSON());
    }

    async delete(req, res) {
        await this.deleteSupplierScenarioService.execute(req.params.id);

        return res.status(204).send();
    }
}

module.exports = SupplierScenarioController;
