const { isCustomerNumber } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');
const Customer = require('../../domain/customer/Customer');

class UpdateCustomerService {
    constructor(customerRepository) {
        if (!customerRepository) {
            throw new Error(
                'UpdateCustomerService requer CustomerRepository.'
            );
        }

        this.customerRepository = customerRepository;
    }

    // byCustomer: only the Customer may also change their own dietary consent.
    async execute(id, data, { byCustomer = false, now = new Date() } = {}) {
        if (
            typeof id !== 'string' ||
            !isCustomerNumber(id)
        ) {
            throw new ValidationError(
                'Identificador de cliente inválido.'
            );
        }

        if (
            !data ||
            typeof data !== 'object' ||
            Array.isArray(data)
        ) {
            throw new ValidationError(
                'Os dados do cliente são inválidos.'
            );
        }

        const allowedFields = [
            'phoneNumber',
            'dietaryRestrictions',
            'addresses',
            ...(byCustomer ? ['dietaryConsent'] : [])
        ];

        const fields = Object.keys(data);

        if (
            fields.length === 0 ||
            fields.some(field => !allowedFields.includes(field))
        ) {
            throw new ValidationError(
                'Os campos enviados são inválidos ou não podem ser atualizados.'
            );
        }

        const existingCustomer =
            await this.customerRepository.findById(id);

        if (!existingCustomer) {
            throw new NotFoundError('Cliente não encontrado.');
        }

        const customer = new Customer({
            customerNumber: existingCustomer.customerNumber,
            userId: existingCustomer.userId,
            phoneNumber: existingCustomer.phoneNumber,
            dietaryRestrictions: existingCustomer.dietaryRestrictions,
            addresses: existingCustomer.addresses ?? [],
            marketingConsent: existingCustomer.marketingConsent,
            dietaryConsent: existingCustomer.dietaryConsent
        });

        const { dietaryConsent: consentGiven, ...changes } = data;

        if (consentGiven !== undefined) {
            customer.changeDietaryConsent(consentGiven, now);
        }

        customer.update(changes);

        const {
            phoneNumber,
            dietaryRestrictions,
            addresses,
            dietaryConsent
        } = customer.toData();

        const updatedCustomer =
            await this.customerRepository.updateById(id, {
                phoneNumber,
                dietaryRestrictions,
                addresses,
                ...(consentGiven !== undefined && { dietaryConsent })
            });

        if (!updatedCustomer) {
            throw new NotFoundError('Cliente não encontrado.');
        }

        return updatedCustomer;
    }
}

module.exports = UpdateCustomerService;
