const DomainValidationError = require('../errors/DomainValidationError');

class RecipeItem {
    constructor({ productId, quantity }) {
        if (typeof productId !== 'string' || !productId.trim()) {
            throw new DomainValidationError(
                'Recipe item product is required.'
            );
        }

        // Quantities are in the abstract stock units of the ingredient.
        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            throw new DomainValidationError(
                'Recipe item quantity must be a positive safe integer.'
            );
        }

        this.productId = productId.trim();
        this.quantity = quantity;

        Object.freeze(this);
    }

    toJSON() {
        return {
            productId: this.productId,
            quantity: this.quantity
        };
    }
}

module.exports = RecipeItem;
