class PredefinedPizzaController {
    constructor({
                    createPredefinedPizzaService,
                    getDefaultPizzaConfigurationService,
                    updateDefaultPizzaConfigurationService,
                    getAvailablePizzaSizesService
                }) {
        this.createPredefinedPizzaService = createPredefinedPizzaService;
        this.getDefaultPizzaConfigurationService = getDefaultPizzaConfigurationService;
        this.updateDefaultPizzaConfigurationService = updateDefaultPizzaConfigurationService;
        this.getAvailablePizzaSizesService = getAvailablePizzaSizesService;

        this.create = this.create.bind(this);
        this.getDefaultConfiguration = this.getDefaultConfiguration.bind(this);
        this.updateDefaultConfiguration = this.updateDefaultConfiguration.bind(this);
        this.getAvailableSizes = this.getAvailableSizes.bind(this);
    }

    async create(req, res) {
        const predefinedPizza =
            await this.createPredefinedPizzaService.execute(req.body);

        return res
            .status(201)
            .location(`/api/predefined-pizzas/${predefinedPizza.id}`)
            .json({
                ...predefinedPizza.toJSON(),
                defaultPizzaConfiguration:
                    predefinedPizza.defaultPizzaConfiguration
            });
    }

    async getDefaultConfiguration(req, res) {
        const configuration =
            await this.getDefaultPizzaConfigurationService.execute(
                req.params.id
            );

        return res.status(200).json(configuration);
    }

    async updateDefaultConfiguration(req, res) {
        await this.updateDefaultPizzaConfigurationService.execute(
            req.params.id,
            req.body
        );

        const configuration =
            await this.getDefaultPizzaConfigurationService.execute(
                req.params.id
            );

        return res.status(200).json(configuration);
    }

    async getAvailableSizes(req, res) {
        const {
            predefinedPizzaId,
            availablePizzaSizes,
            unavailablePizzaSizes,
            priceOf
        } = await this.getAvailablePizzaSizesService.execute(req.params.id);

        return res.status(200).json({
            predefinedPizzaId,
            count: availablePizzaSizes.length,
            // Price derived from the components for each size (domain 3.10).
            availablePizzaSizes: availablePizzaSizes.map(pizzaSize => ({
                ...pizzaSize.toJSON(),
                price: priceOf(pizzaSize.code)
            })),
            unavailablePizzaSizes: unavailablePizzaSizes.map(
                ({ pizzaSize, problems }) => ({
                    ...pizzaSize.toJSON(),
                    problems
                })
            )
        });
    }
}

module.exports = PredefinedPizzaController;
