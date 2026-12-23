class ListCatalogueProductsService {
    constructor(productRepository, catalogueEntryAssembler) {
        this.productRepository = productRepository;
        this.catalogueEntryAssembler = catalogueEntryAssembler;
    }

    async execute({ name, categoryCode, limit, skip } = {}) {
        const products = await this.productRepository.search({
            isSellable: true,
            active: true,
            name,
            categoryCode,
            limit,
            skip
        });

        return this.catalogueEntryAssembler.assembleAll(products);
    }
}

module.exports = ListCatalogueProductsService;