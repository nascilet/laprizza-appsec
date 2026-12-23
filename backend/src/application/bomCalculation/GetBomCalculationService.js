const NotFoundError = require('../errors/NotFoundError');

class GetBomCalculationService {
    constructor(bomCalculationRepository) {
        this.bomCalculationRepository = bomCalculationRepository;
    }

    async execute(id) {
        const calculation = await this.bomCalculationRepository.findById(id);

        if (!calculation) {
            throw new NotFoundError('Cálculo BOM não encontrado.');
        }

        if (calculation.failIfStale()) {
            return this.bomCalculationRepository.save(calculation);
        }

        return calculation;
    }
}

module.exports = GetBomCalculationService;
