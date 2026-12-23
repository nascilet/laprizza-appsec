const { isOpaqueId } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');

class UpdateMyCustomerProfileService {
    constructor({
        customerRepository,
        updateCustomerService
    }) {
        if (!customerRepository) {
            throw new Error(
                'UpdateMyCustomerProfileService requer CustomerRepository.'
            );
        }

        if (!updateCustomerService) {
            throw new Error(
                'UpdateMyCustomerProfileService requer UpdateCustomerService.'
            );
        }

        this.customerRepository = customerRepository;
        this.updateCustomerService = updateCustomerService;
    }

    async execute(userId, data) {
        if (
            typeof userId !== 'string' ||
            !isOpaqueId(userId)
        ) {
            throw new ValidationError(
                'Identificador de utilizador inválido.'
            );
        }

        const existingCustomer =
            await this.customerRepository.findByUserId(userId);

        if (!existingCustomer) {
            throw new NotFoundError(
                'Perfil de cliente não encontrado.'
            );
        }

        await this.updateCustomerService.execute(
            existingCustomer.customerNumber,
            data,
            { byCustomer: true }
        );

        const updatedCustomer =
            await this.customerRepository.findByUserId(userId);

        if (!updatedCustomer) {
            throw new NotFoundError(
                'Não foi possível obter o perfil atualizado.'
            );
        }

        return updatedCustomer;
    }
}

module.exports = UpdateMyCustomerProfileService;
