'use strict';

const ForbiddenError = require('../errors/ForbiddenError');
const { PERMISSIONS, hasPermission } = require('../../domain/user/Permission');

// Without a session the client is a guest. Staff, Managers and Administrators
// do not submit orders in their own name: confirmation is the client's own
// submission (AA08, SUBMIT_OWN_ORDER).
class ResolveOrderClientService {
    constructor({ customerRepository }) {
        this.customerRepository = customerRepository;
    }

    async execute(auth) {
        if (!auth) {
            return { kind: 'GUEST' };
        }

        if (!hasPermission(auth.roles, PERMISSIONS.SUBMIT_OWN_ORDER)) {
            throw new ForbiddenError('Só um cliente pode submeter encomendas com a sua conta.');
        }

        const customer = await this.customerRepository.findByUserId(auth.userId);

        if (!customer) {
            throw new ForbiddenError('A conta não tem perfil de cliente.');
        }

        return { kind: 'ACCOUNT', customerNumber: customer.customerNumber, userId: auth.userId };
    }
}

module.exports = ResolveOrderClientService;
