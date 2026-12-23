const NotFoundError = require('../errors/NotFoundError');

class GetCatalogueProductService {
    constructor(productRepository, catalogueEntryAssembler) {
        this.productRepository = productRepository;
        this.catalogueEntryAssembler = catalogueEntryAssembler;
    }

    async execute(id) {
        const product = await this.productRepository.findById(id);

        if (!product || !product.active || !product.isSellable) {
            throw new NotFoundError(
                'Product is not available in the catalogue.'
            );
        }

        return this.catalogueEntryAssembler.assemble(product);
    }
}

module.exports = GetCatalogueProductService;