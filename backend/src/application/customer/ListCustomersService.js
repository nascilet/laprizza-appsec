const { isEmailShape } = require('../../domain/shared/text');
const ValidationError = require('../errors/ValidationError');

class ListCustomersService {
    constructor(customerRepository) {
        if (!customerRepository) {
            throw new Error(
                'ListCustomersService requer CustomerRepository.'
            );
        }

        this.customerRepository = customerRepository;
    }

    async execute({ name, email, phoneNumber } = {}) {
        const filters = {};

        if (name !== undefined) {
            if (
                typeof name !== 'string' ||
                !name.trim()
            ) {
                throw new ValidationError(
                    'O nome de pesquisa é inválido.'
                );
            }

            filters.name = name.trim();
        }

        if (email !== undefined) {
            if (
                typeof email !== 'string' ||
                !isEmailShape(email.trim())
            ) {
                throw new ValidationError(
                    'O email de pesquisa é inválido.'
                );
            }

            filters.email = email.trim();
        }

        if (phoneNumber !== undefined) {
            if (
                typeof phoneNumber !== 'string' ||
                !/^\+?[0-9\s().-]{7,20}$/.test(phoneNumber.trim())
            ) {
                throw new ValidationError(
                    'O número de telefone de pesquisa é inválido.'
                );
            }

            filters.phoneNumber = phoneNumber.trim();
        }

        return this.customerRepository.findAll(filters);
    }
}

module.exports = ListCustomersService;