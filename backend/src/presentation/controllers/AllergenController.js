class AllergenController {
    constructor({
                    createAllergenService,
                    getAllergenByIdService,
                    searchAllergensService,
                    updateAllergenService,
                    deleteAllergenService
                }) {
        this.createAllergenService = createAllergenService;
        this.getAllergenByIdService = getAllergenByIdService;
        this.searchAllergensService = searchAllergensService;
        this.updateAllergenService = updateAllergenService;
        this.deleteAllergenService = deleteAllergenService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.update = this.update.bind(this);
        this.delete = this.delete.bind(this);
    }

    async create(req, res) {
        const allergen = await this.createAllergenService.execute(req.body);

        return res
            .status(201)
            .location(`/api/allergens/${allergen.code}`)
            .json(allergen.toJSON());
    }

    async list(req, res) {
        const allergens = await this.searchAllergensService.execute(
            req.query.name
        );

        return res.status(200).json({
            count: allergens.length,
            allergens: allergens.map(allergen => allergen.toJSON())
        });
    }

    async getById(req, res) {
        const allergen = await this.getAllergenByIdService.execute(
            req.params.code
        );

        return res.status(200).json(allergen.toJSON());
    }

    async update(req, res) {
        const allergen = await this.updateAllergenService.execute(
            req.params.code,
            req.body
        );

        return res.status(200).json(allergen.toJSON());
    }

    async delete(req, res) {
        await this.deleteAllergenService.execute(req.params.code);

        return res.status(204).send();
    }
}

module.exports = AllergenController;
