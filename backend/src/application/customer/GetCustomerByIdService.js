const { isCustomerNumber } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');

class GetCustomerByIdService {
    constructor(customerRepository) {
        if (!customerRepository) {
            throw new Error(
                'GetCustomerByIdService requer CustomerRepository.'
            );
        }

        this.customerRepository = customerRepository;
    }

    async execute(id) {
        if (
            typeof id !== 'string' ||
            !isCustomerNumber(id)
        ) {
            throw new ValidationError(
                'Identificador de cliente inválido.'
            );
        }

        const customer = await this.customerRepository.findById(id);

        if (!customer) {
            throw new NotFoundError('Cliente não encontrado.');
        }

        return customer;
    }
}

module.exports = GetCustomerByIdService;
