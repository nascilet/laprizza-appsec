'use strict';

const { randomUUID } = require('node:crypto');

const PizzaWorkItem = require('../../../src/domain/order/PizzaWorkItem');
const OrderedPizzaSnapshot = require('../../../src/domain/order/OrderedPizzaSnapshot');

// Pizzas of the preparation queue (BCK12) for AI07 tests.
function pizza({ doughUnits = 2, toppings = 2, name = 'Pepperoni' } = {}) {
    const components = [
        { productId: 'PRD-DOUGH', name: 'Massa', pizzaComponentTypeCode: 'BASE_DOUGH', unitPrice: 1, isAggregate: true },
        { productId: 'PRD-SAUCE', name: 'Molho', pizzaComponentTypeCode: 'BASE_SAUCE', unitPrice: 0.5 },
        { productId: 'PRD-CHEESE', name: 'Mozzarella', pizzaComponentTypeCode: 'CHEESE', unitPrice: 1 }
    ];

    for (let i = 1; i <= toppings; i += 1) {
        components.push({ productId: `PRD-TOP-${i}`, name: `Cobertura ${i}`, pizzaComponentTypeCode: 'TOPPING', unitPrice: 1 });
    }

    return new OrderedPizzaSnapshot({
        kind: 'PREDEFINED', sourceProductId: 'PRD-PIZZA', name, pizzaSizeCode: 'MEDIUM', sizeName: 'Média',
        components, doughUnits
    });
}

// workItems({ orderNumber, markerCode, confirmedAt, statuses: ['PENDING', ...], firstSequence })
function workItems({ orderNumber, markerCode = null, confirmedAt, statuses = ['PENDING'], firstSequence = 1, startedAt = null, completedAt = null }) {
    const orderId = randomUUID();

    return statuses.map((status, index) => new PizzaWorkItem({
        id: PizzaWorkItem.workItemId(orderNumber, index + 1),
        orderId,
        orderNumber,
        lineNo: 1,
        unitIndex: index + 1,
        serviceGroupId: orderNumber,
        markerCode,
        pizza: pizza({ doughUnits: 1 + (index % 3) }),
        confirmedAt,
        acceptanceSequence: firstSequence + index,
        status,
        startedAt: status === 'PENDING' ? null : startedAt,
        completedAt: status === 'COMPLETED' ? completedAt : null
    }));
}

module.exports = { pizza, workItems };
