const ProductCategory = require(
    '../../domain/productCategory/ProductCategory'
);

class CreateProductCategoryService {
    constructor(productCategoryRepository) {
        this.productCategoryRepository = productCategoryRepository;
    }

    async execute(data) {
        // The identity is the category code, chosen by the domain (ADR-0024).
        const category = ProductCategory.create({
            code: data.code ?? null,
            name: data.name,
            description: data.description ?? '',
            forPredefinedPizzas: data.forPredefinedPizzas ?? false
        });

        // Um nome repetido é rejeitado pelo repositório (ConflictError).
        return this.productCategoryRepository.create({
            code: category.code,
            name: category.name,
            description: category.description,
            forPredefinedPizzas: category.forPredefinedPizzas
        });
    }
}

module.exports = CreateProductCategoryService;