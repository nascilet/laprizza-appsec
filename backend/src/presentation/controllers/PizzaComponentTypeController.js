
class PizzaComponentTypeController {
    constructor({
        createPizzaComponentTypeService,
        getPizzaComponentTypeByIdService,
        searchPizzaComponentTypesService,
        updatePizzaComponentTypeService,
        deletePizzaComponentTypeService
    }) {
        this.createPizzaComponentTypeService = createPizzaComponentTypeService;
        this.getPizzaComponentTypeByIdService = getPizzaComponentTypeByIdService;
        this.searchPizzaComponentTypesService = searchPizzaComponentTypesService;
        this.updatePizzaComponentTypeService = updatePizzaComponentTypeService;
        this.deletePizzaComponentTypeService = deletePizzaComponentTypeService;

        this.create = this.create.bind(this);
        this.getById = this.getById.bind(this);
        this.list = this.list.bind(this);
        this.update = this.update.bind(this);
        this.remove = this.remove.bind(this);
    }

    async create(req, res) {
        const type =
            await this.createPizzaComponentTypeService.execute(
                req.body
            );

        return res.status(201).json(type.toJSON());
    }

    async list(req, res) {
        const types =
            await this.searchPizzaComponentTypesService.execute(
                req.query.name
            );

        return res.status(200).json(
            types.map(type => type.toJSON())
        );
    }

    async getById(req, res) {
        const type =
            await this.getPizzaComponentTypeByIdService.execute(
                req.params.code
            );

        return res.status(200).json(type.toJSON());
    }

    async update(req, res) {
        const type =
            await this.updatePizzaComponentTypeService.execute(
                req.params.code,
                req.body
            );

        return res.status(200).json(type.toJSON());
    }

    async remove(req, res) {
        await this.deletePizzaComponentTypeService.execute(
            req.params.code
        );

        return res.status(204).send();
    }
}

module.exports = PizzaComponentTypeController;
