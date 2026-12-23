class PizzaSizeController {
    constructor({
                    createPizzaSizeService,
                    getPizzaSizeByIdService,
                    searchPizzaSizesService,
                    updatePizzaSizeService,
                    deletePizzaSizeService
                }) {
        this.createPizzaSizeService = createPizzaSizeService;
        this.getPizzaSizeByIdService = getPizzaSizeByIdService;
        this.searchPizzaSizesService = searchPizzaSizesService;
        this.updatePizzaSizeService = updatePizzaSizeService;
        this.deletePizzaSizeService = deletePizzaSizeService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.update = this.update.bind(this);
        this.delete = this.delete.bind(this);
    }

    async create(req, res) {
        const pizzaSize = await this.createPizzaSizeService.execute(req.body);

        return res
            .status(201)
            .location(`/api/pizza-sizes/${pizzaSize.code}`)
            .json(pizzaSize.toJSON());
    }

    async list(req, res) {
        const pizzaSizes = await this.searchPizzaSizesService.execute(
            req.query.name
        );

        return res.status(200).json({
            count: pizzaSizes.length,
            pizzaSizes: pizzaSizes.map(pizzaSize => pizzaSize.toJSON())
        });
    }

    async getById(req, res) {
        const pizzaSize = await this.getPizzaSizeByIdService.execute(
            req.params.code
        );

        return res.status(200).json(pizzaSize.toJSON());
    }

    async update(req, res) {
        const pizzaSize = await this.updatePizzaSizeService.execute(
            req.params.code,
            req.body
        );

        return res.status(200).json(pizzaSize.toJSON());
    }

    async delete(req, res) {
        await this.deletePizzaSizeService.execute(req.params.code);

        return res.status(204).send();
    }
}

module.exports = PizzaSizeController;