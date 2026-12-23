'use strict';

const NotFoundError = require('../errors/NotFoundError');
const { PERMISSIONS, hasPermission } = require('../../domain/user/Permission');
const { matchesOrderAccessToken } = require('./orderAccessToken');

// Not found for anyone without access, so order identifiers cannot be probed.
// AA08: Managers and Staff read every order; a guest order needs its access
// token; an account order needs its owner, while the owner still holds the
// Customer permission. Order numbers and delivery markers are never
// credentials.
class GetOrderService {
    constructor({ orderRepository, pizzaWorkItemRepository }) {
        this.orderRepository = orderRepository;
        this.pizzaWorkItemRepository = pizzaWorkItemRepository;
    }

    async execute(orderId, { auth = null, accessToken = null } = {}) {
        const order = await this.orderRepository.findById(orderId);

        if (!order || !GetOrderService.canView(order, auth, accessToken)) {
            throw new NotFoundError('Encomenda não encontrada.');
        }

        return { order, workItems: await this.pizzaWorkItemRepository.findByOrderId(order.id) };
    }

    static canView(order, auth, accessToken) {
        if (auth && hasPermission(auth.roles, PERMISSIONS.VIEW_ORDERS_AND_QUEUE)) {
            return true;
        }

        if (order.client.isGuest) {
            return matchesOrderAccessToken(accessToken, order.client.accessTokenHash);
        }

        return auth !== null
            && order.client.userId === auth.userId
            && hasPermission(auth.roles, PERMISSIONS.VIEW_OWN_ORDER);
    }
}

module.exports = GetOrderService;
