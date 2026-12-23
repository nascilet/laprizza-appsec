
const StockUnits = require('./StockUnits');
const DomainValidationError = require('../errors/DomainValidationError');

class StockInformation {
    constructor({ stockUnits }) {
        this.stockUnits = new StockUnits(stockUnits);

        Object.freeze(this);
    }

    increase(quantity) {
        this.#validateQuantity(quantity);

        const current = this.stockUnits.value;
        const result = current + quantity;

        if (!Number.isSafeInteger(result)) {
            throw new DomainValidationError(
                'Stock quantity exceeds the maximum safe integer.'
            );
        }

        return new StockInformation({
            stockUnits: result
        });
    }

    decrease(quantity) {
        this.#validateQuantity(quantity);

        const current = this.stockUnits.value;

        if (quantity > current) {
            throw new DomainValidationError(
                'Insufficient stock units.'
            );
        }

        return new StockInformation({
            stockUnits: current - quantity
        });
    }

    #validateQuantity(quantity) {
        if (
            !Number.isSafeInteger(quantity) ||
            quantity <= 0
        ) {
            throw new DomainValidationError(
                'Stock adjustment quantity must be a positive safe integer.'
            );
        }
    }

    toJSON() {
        return {
            stockUnits: this.stockUnits.value
        };
    }
}

module.exports = StockInformation;
