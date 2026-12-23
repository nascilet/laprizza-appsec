
const StockUnits = require('./StockUnits');
const DomainValidationError = require('../errors/DomainValidationError');

class ComponentSizeConfiguration {
    constructor({
                    pizzaSizeCode,
                    price,
                    stockUnitsConsumed = null
                }) {
        if (
            typeof pizzaSizeCode !== 'string' ||
            !pizzaSizeCode.trim()
        ) {
            throw new DomainValidationError(
                'Pizza size is required for a component size configuration.'
            );
        }

        if (
            typeof price !== 'number' ||
            !Number.isFinite(price) ||
            price < 0
        ) {
            throw new DomainValidationError(
                'Component price must be a non-negative finite number.'
            );
        }

        this.pizzaSizeCode = pizzaSizeCode.trim();
        this.price = price;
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

        return new ComponentSizeConfiguration({
            pizzaSizeCode: this.pizzaSizeCode,
            price: this.price
        });
    }

    toJSON() {
        return {
            pizzaSizeCode: this.pizzaSizeCode,
            price: this.price,
            stockUnitsConsumed:
                this.stockUnitsConsumed?.value ?? null
        };
    }
}

module.exports = ComponentSizeConfiguration;