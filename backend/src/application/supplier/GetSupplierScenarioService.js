const NotFoundError = require('../errors/NotFoundError');

class GetSupplierScenarioService {
    constructor(supplierScenarioRepository) {
        this.supplierScenarioRepository = supplierScenarioRepository;
    }

    async execute(id) {
        const scenario = await this.supplierScenarioRepository.findById(id);

        if (!scenario) {
            throw new NotFoundError('Cenário de fornecedores não encontrado.');
        }

        return scenario;
    }
}

module.exports = GetSupplierScenarioService;
