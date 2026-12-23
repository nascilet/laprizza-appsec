class SearchSupplierScenariosService {
    constructor(supplierScenarioRepository) {
        this.supplierScenarioRepository = supplierScenarioRepository;
    }

    async execute({ name } = {}) {
        const cleanName = typeof name === 'string' ? name.trim() : '';

        return this.supplierScenarioRepository.search(cleanName ? { name: cleanName } : {});
    }
}

module.exports = SearchSupplierScenariosService;
