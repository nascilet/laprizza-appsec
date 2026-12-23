const { isOpaqueId } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');
const Customer = require('../../domain/customer/Customer');

// GDPR / Table 1: only the Customer manages their own optional marketing consent.
class UpdateMyMarketingConsentService {
    constructor(customerRepository) {
        if (!customerRepository) {
            throw new Error(
                'UpdateMyMarketingConsentService requer CustomerRepository.'
            );
        }

        this.customerRepository = customerRepository;
    }

    async execute(userId, { granted } = {}, now = new Date()) {
        if (
            typeof userId !== 'string' ||
            !isOpaqueId(userId)
        ) {
            throw new ValidationError('Identificador de utilizador inválido.');
        }

        if (typeof granted !== 'boolean') {
            throw new ValidationError(
                'O consentimento de marketing tem de ser verdadeiro ou falso.'
            );
        }

        const existingCustomer =
            await this.customerRepository.findByUserId(userId);

        if (!existingCustomer) {
            throw new NotFoundError('Perfil de cliente não encontrado.');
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

        customer.changeMarketingConsent(granted, now);

        const updated = await this.customerRepository.updateById(customer.customerNumber, {
            marketingConsent: customer.toData().marketingConsent
        });

        if (!updated) {
            throw new NotFoundError('Perfil de cliente não encontrado.');
        }

        return this.customerRepository.findByUserId(userId);
    }
}

module.exports = UpdateMyMarketingConsentService;
