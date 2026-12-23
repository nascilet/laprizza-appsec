const StockUnits = require('./StockUnits');
const DomainValidationError = require('../errors/DomainValidationError');

class SellingInformation {
    constructor({ price, stockUnitsConsumed = null }) {
        if (
            typeof price !== 'number' ||
            !Number.isFinite(price) ||
            price < 0
        ) {
            throw new DomainValidationError(
                'Selling price must be a non-negative finite number.'
            );
        }

        this.price = price;

        // Units consumed per sale; null while undefined, which planning reports as missing.
        this.stockUnitsConsumed =
            stockUnitsConsumed === null
                ? null
                : new StockUnits(stockUnitsConsumed);

        Object.freeze(this);
    }

    withoutStockUnits() {
        if (this.stockUnitsConsumed === null) {
            return this;
        }

        return new SellingInformation({ price: this.price });
    }

    toJSON() {
        return {
            price: this.price,
            stockUnitsConsumed: this.stockUnitsConsumed?.value ?? null
        };
    }
}

module.exports = SellingInformation;
