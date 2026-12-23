const NotFoundError = require('../errors/NotFoundError');

class GetProductCategoryByIdService {
    constructor(productCategoryRepository) {
        this.productCategoryRepository = productCategoryRepository;
    }

    async execute(id) {
        const category = await this.productCategoryRepository.findById(id);

        if (!category) {
            throw new NotFoundError(
                'Categoria de produto não encontrada.'
            );
        }

        return category;
    }
}

module.exports = GetProductCategoryByIdService;