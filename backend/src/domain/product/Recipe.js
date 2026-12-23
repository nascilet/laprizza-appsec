const RecipeItem = require('./RecipeItem');
const DomainValidationError = require('../errors/DomainValidationError');

class Recipe {
    constructor({ items }) {
        if (!Array.isArray(items) || items.length === 0) {
            throw new DomainValidationError(
                'A recipe requires at least one item.'
            );
        }

        const recipeItems = items.map(item =>
            item instanceof RecipeItem ? item : new RecipeItem(item)
        );

        const productIds = recipeItems.map(item => item.productId);

        if (new Set(productIds).size !== productIds.length) {
            throw new DomainValidationError(
                'The same ingredient cannot occur more than once in a recipe.'
            );
        }

        this.items = Object.freeze(recipeItems);

        Object.freeze(this);
    }

    includes(productId) {
        return this.items.some(item => item.productId === productId);
    }

    toJSON() {
        return {
            items: this.items.map(item => item.toJSON())
        };
    }
}

module.exports = Recipe;
