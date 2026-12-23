'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const OrderedPizzaSnapshot = require('./OrderedPizzaSnapshot');

const MAX_QUANTITY = 20;

class OrderItem {
    constructor({ lineNo, quantity, pizza } = {}) {
        if (!Number.isSafeInteger(lineNo) || lineNo < 1) {
            throw new DomainValidationError('O número da linha da encomenda tem de ser um inteiro positivo.');
        }

        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
            throw new DomainValidationError(
                `A quantidade de cada pizza tem de ser um inteiro entre 1 e ${MAX_QUANTITY}.`
            );
        }

        this.lineNo = lineNo;
        this.quantity = quantity;
        this.pizza = pizza instanceof OrderedPizzaSnapshot ? pizza : new OrderedPizzaSnapshot(pizza);
        this.unitPrice = this.pizza.unitPrice;
        this.lineTotal = Math.round(this.unitPrice * 100) * quantity / 100;

        Object.freeze(this);
    }

    toJSON() {
        return {
            lineNo: this.lineNo,
            quantity: this.quantity,
            unitPrice: this.unitPrice,
            lineTotal: this.lineTotal,
            pizza: this.pizza.toJSON()
        };
    }
}

OrderItem.MAX_QUANTITY = MAX_QUANTITY;

module.exports = OrderItem;
