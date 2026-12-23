class SearchSuppliersService {
    constructor(supplierRepository) {
        this.supplierRepository = supplierRepository;
    }

    async execute({ text } = {}) {
        const cleanText = typeof text === 'string' ? text.trim() : '';

        return this.supplierRepository.search(cleanText ? { text: cleanText } : {});
    }
}

module.exports = SearchSuppliersService;
