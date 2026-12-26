'use strict';

const { compareCodeUnits } = require('../../domain/shared/text');

const { toFulfilment } = require('./orderRequest');

// Prices a draft without storing anything or reserving a marker.
class QuoteOrderService {
    constructor({ orderSnapshotAssembler }) {
        this.orderSnapshotAssembler = orderSnapshotAssembler;
    }

    async execute({ items, fulfilment }) {
        const requestedFulfilment = toFulfilment(fulfilment);
        const lines = await this.orderSnapshotAssembler.assemble(items);

        const quotedLines = lines.map(line => {
            const lineTotalInCents = Math.round(line.pizza.unitPrice * 100) * line.quantity;

            return {
                lineNo: line.lineNo,
                quantity: line.quantity,
                unitPrice: line.pizza.unitPrice,
                lineTotal: lineTotalInCents / 100,
                pizza: line.pizza.toJSON()
            };
        });

        const totalInCents = quotedLines.reduce((total, line) => total + Math.round(line.lineTotal * 100), 0);

        return {
            fulfilment: requestedFulfilment.toJSON(),
            items: quotedLines,
            pizzaCount: quotedLines.reduce((total, line) => total + line.quantity, 0),
            totalPrice: totalInCents / 100,
            allergenCodes: [...new Set(quotedLines.flatMap(line => line.pizza.allergenCodes))].sort(compareCodeUnits)
        };
    }
}

module.exports = QuoteOrderService;
