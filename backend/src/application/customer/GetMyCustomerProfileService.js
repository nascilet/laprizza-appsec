const { isOpaqueId } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');

class GetMyCustomerProfileService {
    constructor(customerRepository) {
        if (!customerRepository) {
            throw new Error(
                'GetMyCustomerProfileService requer CustomerRepository.'
            );
        }

        this.customerRepository = customerRepository;
    }

    async execute(userId) {
        if (
            typeof userId !== 'string' ||
            !isOpaqueId(userId)
        ) {
            throw new ValidationError(
                'Identificador de utilizador inválido.'
            );
        }

        const customer =
            await this.customerRepository.findByUserId(userId);

        if (!customer) {
            throw new NotFoundError(
                'Perfil de cliente não encontrado.'
            );
        }

        return customer;
    }
}

module.exports = GetMyCustomerProfileService;