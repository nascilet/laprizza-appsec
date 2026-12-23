class GetKitchenConfigurationsService {

    constructor(kitchenConfigurationRepository) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
    }

    async execute() {
        return await this.kitchenConfigurationRepository.findAll();
    }
}

module.exports = GetKitchenConfigurationsService;
