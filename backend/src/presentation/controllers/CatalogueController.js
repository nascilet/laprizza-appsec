class CatalogueController {
    constructor({
                    listCatalogueProductsService,
                    getCatalogueProductService,
                    getPizzaBuilderOptionsService
                }) {
        this.listCatalogueProductsService = listCatalogueProductsService;
        this.getCatalogueProductService = getCatalogueProductService;
        this.getPizzaBuilderOptionsService = getPizzaBuilderOptionsService;

        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.pizzaBuilder = this.pizzaBuilder.bind(this);
    }

    // WEB08: options to personalize a pizza.
    async pizzaBuilder(req, res) {
        return res.status(200).json(await this.getPizzaBuilderOptionsService.execute());
    }

    async list(req, res) {
        const products = await this.listCatalogueProductsService.execute({
            name: req.query.name,
            categoryCode: req.query.categoryCode,
            limit: req.query.limit,
            skip: req.query.skip
        });

        return res.status(200).json({
            count: products.length,
            products
        });
    }

    async getById(req, res) {
        const product = await this.getCatalogueProductService.execute(
            req.params.id
        );

        return res.status(200).json(product);
    }
}

module.exports = CatalogueController;