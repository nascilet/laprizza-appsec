class SearchAllergensService {
    constructor(allergenRepository) {
        this.allergenRepository = allergenRepository;
    }

    async execute(name) {
        return this.allergenRepository.search(name?.trim() || undefined);
    }
}

module.exports = SearchAllergensService;
