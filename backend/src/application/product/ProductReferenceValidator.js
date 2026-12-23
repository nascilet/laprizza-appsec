
const ValidationError = require('../errors/ValidationError');

class ProductReferenceValidator {
    constructor({
        productCategoryRepository,
        allergenRepository,
        pizzaComponentTypeRepository,
        productRepository
    }) {
        this.productCategoryRepository = productCategoryRepository;
        this.allergenRepository = allergenRepository;
        this.pizzaComponentTypeRepository =
            pizzaComponentTypeRepository;
        this.productRepository = productRepository;
    }

    async validate(product) {
        const category =
            await this.productCategoryRepository.findById(
                product.categoryCode
            );

        if (!category) {
            throw new ValidationError(
                'Product category does not exist.'
            );
        }

        // Domain rule 4.5: a predefined pizza belongs to a category marked
        // for predefined pizzas (e.g. not "Beverages" or "Desserts").
        if (product.isPredefinedPizza && !category.forPredefinedPizzas) {
            throw new ValidationError(
                'A predefined pizza must belong to a category marked for predefined pizzas.'
            );
        }

        for (const allergenCode of product.allergenCodes) {
            const allergen =
                await this.allergenRepository.findById(
                    allergenCode
                );

            if (!allergen) {
                throw new ValidationError(
                    `Allergen does not exist: ${allergenCode}`
                );
            }
        }

        if (product.pizzaComponentTypeCode !== null &&
            product.pizzaComponentTypeCode !== undefined) {

            const componentType =
                await this.pizzaComponentTypeRepository.findById(
                    product.pizzaComponentTypeCode
                );

            if (!componentType) {
                throw new ValidationError(
                    'Pizza component type does not exist.'
                );
            }
        }

        if (product.recipe != null) {
            await this.validateRecipe(product);
        }

        return true;
    }

    async validateRecipe(product) {
        for (const { productId } of product.recipe.items) {
            const ingredient =
                await this.productRepository.findById(productId);

            if (!ingredient) {
                throw new ValidationError(
                    `Recipe ingredient does not exist: ${productId}`
                );
            }

            if (ingredient.isPredefinedPizza) {
                throw new ValidationError(
                    `A predefined pizza cannot be a recipe ingredient: ${productId}`
                );
            }

            // The BOM goes pizza -> components -> their ingredients, so an
            // ingredient is itself a pizza component (raw material or aggregate).
            if (ingredient.pizzaComponentTypeCode === null) {
                throw new ValidationError(
                    `A recipe ingredient must be a pizza component: ${productId}`
                );
            }
        }

        // A cycle would make the BOM expansion of planning endless.
        if (await this.reachesThroughRecipes(product.recipe, product.id)) {
            throw new ValidationError(
                'The recipe creates a cycle between products.'
            );
        }
    }

    async reachesThroughRecipes(recipe, targetId) {
        const visited = new Set();
        const pending = recipe.items.map(item => item.productId);

        while (pending.length > 0) {
            const productId = pending.pop();

            if (productId === targetId) {
                return true;
            }

            if (visited.has(productId)) {
                continue;
            }

            visited.add(productId);

            const ingredient =
                await this.productRepository.findById(productId);

            for (const item of ingredient?.recipe?.items ?? []) {
                pending.push(item.productId);
            }
        }

        return false;
    }
}

module.exports = ProductReferenceValidator;
