const NotFoundError = require('../errors/NotFoundError');

function withReason(error, reason) {
    error.reason = reason;
    return error;
}

// AI06: confirmed supplier scenarios are made available to the AI Planning
// Service through a back-end endpoint, in the offer format it consumes.
class GetSupplierScenarioPlanningOffersService {
    constructor({ supplierScenarioRepository, supplierScenarioPlanningAssembler }) {
        this.supplierScenarioRepository = supplierScenarioRepository;
        this.assembler = supplierScenarioPlanningAssembler;
    }

    async execute(id) {
        const scenario = await this.supplierScenarioRepository.findById(id);

        // Only confirmed scenarios are planning inputs (domain rule 4.14).
        if (!scenario || !scenario.confirmed) {
            throw withReason(
                new NotFoundError('Confirmed supplier scenario not found'),
                'SUPPLIER_SCENARIO_NOT_FOUND'
            );
        }

        return this.assembler.toPlanningDataset(scenario);
    }
}

module.exports = GetSupplierScenarioPlanningOffersService;
