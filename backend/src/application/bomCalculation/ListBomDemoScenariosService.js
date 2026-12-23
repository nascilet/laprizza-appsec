// AI01: demonstration scenarios (simulated, reproducible inputs). They are
// only offered when the demonstration data is enabled.
class ListBomDemoScenariosService {
    constructor(planningScenarioRepository, applicationSettings) {
        this.planningScenarioRepository = planningScenarioRepository;
        this.applicationSettings = applicationSettings;
    }

    async execute() {
        if (!this.applicationSettings.planningDemoEnabled) {
            return [];
        }

        return this.planningScenarioRepository.listBomScenarios();
    }
}

module.exports = ListBomDemoScenariosService;
