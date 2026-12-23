function toResponse(productId, configuration) {
    return {
        productId,
        ...configuration.toJSON()
    };
}

class ComponentSizeConfigurationController {
    constructor({
                    configureComponentSizeService,
                    listComponentSizeConfigurationsService,
                    getComponentSizeConfigurationService,
                    removeComponentSizeConfigurationService
                }) {
        this.configureComponentSizeService = configureComponentSizeService;
        this.listComponentSizeConfigurationsService = listComponentSizeConfigurationsService;
        this.getComponentSizeConfigurationService = getComponentSizeConfigurationService;
        this.removeComponentSizeConfigurationService = removeComponentSizeConfigurationService;

        this.configure = this.configure.bind(this);
        this.list = this.list.bind(this);
        this.getByPizzaSize = this.getByPizzaSize.bind(this);
        this.remove = this.remove.bind(this);
    }

    async configure(req, res) {
        const { productId, pizzaSizeCode } = req.params;

        const { configuration, created } =
            await this.configureComponentSizeService.execute(
                productId,
                pizzaSizeCode,
                req.body
            );

        if (created) {
            res
                .status(201)
                .location(
                    `/api/products/${productId}/size-configurations/${pizzaSizeCode}`
                );
        } else {
            res.status(200);
        }

        return res.json(toResponse(productId, configuration));
    }

    async list(req, res) {
        const { productId } = req.params;

        const configurations =
            await this.listComponentSizeConfigurationsService.execute(
                productId
            );

        return res.status(200).json({
            count: configurations.length,
            componentSizeConfigurations: configurations.map(configuration =>
                toResponse(productId, configuration)
            )
        });
    }

    async getByPizzaSize(req, res) {
        const { productId, pizzaSizeCode } = req.params;

        const configuration =
            await this.getComponentSizeConfigurationService.execute(
                productId,
                pizzaSizeCode
            );

        return res.status(200).json(toResponse(productId, configuration));
    }

    async remove(req, res) {
        const { productId, pizzaSizeCode } = req.params;

        await this.removeComponentSizeConfigurationService.execute(
            productId,
            pizzaSizeCode
        );

        return res.status(204).send();
    }
}

module.exports = ComponentSizeConfigurationController;