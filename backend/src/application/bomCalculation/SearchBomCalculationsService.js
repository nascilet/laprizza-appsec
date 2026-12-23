class SearchBomCalculationsService {
    constructor(bomCalculationRepository) {
        this.bomCalculationRepository = bomCalculationRepository;
    }

    async execute() {
        return this.bomCalculationRepository.search();
    }
}

module.exports = SearchBomCalculationsService;
