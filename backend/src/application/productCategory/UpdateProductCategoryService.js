const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');


const ProductCategory = require('../../domain/productCategory/ProductCategory');

class UpdateProductCategoryService {
    constructor(productCategoryRepository) {
        this.productCategoryRepository = productCategoryRepository;
    }

    async execute(id, data) {
        const category = await this.productCategoryRepository.findById(id);

        if (!category) {
            throw new NotFoundError(
                'Categoria de produto não encontrada.'
            );
        }

        if (
            !data ||
            typeof data !== 'object' ||
            Array.isArray(data)
        ) {
            throw new ValidationError(
                'Os dados da categoria são inválidos.'
            );
        }

        const allowedFields = ['name', 'description', 'forPredefinedPizzas'];
        const suppliedFields = Object.keys(data);

        if (
            suppliedFields.length === 0 ||
            suppliedFields.some(
                field => !allowedFields.includes(field)
            )
        ) {
            throw new ValidationError(
                'Indica pelo menos um campo válido: name, description ou forPredefinedPizzas.'
            );
        }

        const updatedName = Object.hasOwn(data, 'name')
            ? data.name
            : category.name;

        const updatedDescription = Object.hasOwn(data, 'description')
            ? data.description
            : category.description;

        const updatedForPredefinedPizzas = Object.hasOwn(data, 'forPredefinedPizzas')
            ? data.forPredefinedPizzas
            : category.forPredefinedPizzas ?? false;

        const validatedCategory = new ProductCategory({
            code: category.code,
            name: updatedName,
            description: updatedDescription,
            forPredefinedPizzas: updatedForPredefinedPizzas
        });

        // Domain rule 4.5: predefined pizzas must stay in a pizza category.
        if (
            category.forPredefinedPizzas &&
            !validatedCategory.forPredefinedPizzas &&
            await this.productCategoryRepository.hasPredefinedPizzas(category.code)
        ) {
            throw new ConflictError(
                'A categoria tem pizzas predefinidas associadas e tem de continuar a ser uma categoria de pizzas.'
            );
        }

        // Um nome repetido é rejeitado pelo repositório (ConflictError).
        return this.productCategoryRepository.update({
            code: validatedCategory.code,
            name: validatedCategory.name,
            description: validatedCategory.description,
            forPredefinedPizzas: validatedCategory.forPredefinedPizzas
        });
    }
}

module.exports = UpdateProductCategoryService;
