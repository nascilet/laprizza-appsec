const NotFoundError = require('../errors/NotFoundError');

// Planning results keep a copy of the offer conditions they used, so deleting
// a scenario does not change the meaning of earlier results (domain 3.26).
class DeleteSupplierScenarioService {
    constructor(supplierScenarioRepository) {
        this.supplierScenarioRepository = supplierScenarioRepository;
    }

    async execute(id) {
        const deleted = await this.supplierScenarioRepository.deleteById(id);

        if (!deleted) {
            throw new NotFoundError('Cenário de fornecedores não encontrado.');
        }
    }
}

module.exports = DeleteSupplierScenarioService;
