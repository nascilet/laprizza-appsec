class SearchPizzaSizesService {
    constructor(pizzaSizeRepository) {
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute(name) {
        return this.pizzaSizeRepository.search(name?.trim() || undefined);
    }
}

module.exports = SearchPizzaSizesService;