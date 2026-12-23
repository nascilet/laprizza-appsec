'use strict';

const NotFoundError = require('../errors/NotFoundError');

const DEFAULT_LIMIT = 100;

class ListOrdersService {
    constructor({ orderRepository, customerRepository }) {
        this.orderRepository = orderRepository;
        this.customerRepository = customerRepository;
    }

    // Internal view (Manager, Staff).
    async execute({ status = null, markerCode = null, from = null, to = null, limit = DEFAULT_LIMIT } = {}) {
        return this.orderRepository.search({
            statuses: status ? [status] : null,
            markerCode,
            from,
            to,
            limit
        });
    }

    async executeForCustomer(userId, { limit = DEFAULT_LIMIT } = {}) {
        const customer = await this.customerRepository.findByUserId(userId);

        if (!customer) {
            throw new NotFoundError('Perfil de cliente não encontrado.');
        }

        return this.orderRepository.search({ customerNumber: customer.customerNumber, limit });
    }
}

module.exports = ListOrdersService;
