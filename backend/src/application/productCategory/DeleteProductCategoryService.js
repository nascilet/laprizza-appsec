const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');


class DeleteProductCategoryService {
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

        const isReferenced =
            await this.productCategoryRepository.isReferenced(id);

        if (isReferenced) {
            throw new ConflictError(
                'Não é possível eliminar uma categoria associada a produtos.'
            );
        }

        const deletedCategory =
            await this.productCategoryRepository.deleteById(id);

        if (!deletedCategory) {
            throw new NotFoundError(
                'Categoria de produto não encontrada.'
            );
        }

        return deletedCategory;
    }
}

module.exports = DeleteProductCategoryService;
