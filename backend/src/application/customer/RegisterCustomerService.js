const ValidationError = require('../errors/ValidationError');
const Customer = require('../../domain/customer/Customer');
const { ROLES } = require('../../domain/user/Role');

class RegisterCustomerService {
    constructor({ customerRepository, userRepository, customerNumberGenerator }) {
        if (!customerRepository || !userRepository || !customerNumberGenerator) {
            throw new Error(
                'RegisterCustomerService requer CustomerRepository, UserRepository e CustomerNumberGenerator.'
            );
        }

        this.customerRepository = customerRepository;
        this.userRepository = userRepository;
        this.customerNumberGenerator = customerNumberGenerator;
    }

    async execute({
        userId,
        phoneNumber,
        dietaryRestrictions = [],
        addresses = [],
        marketingConsent = false,
        dietaryConsent = false
    }) {
        const user = await this.userRepository.findById(userId);

        if (!user || !user.roles.includes(ROLES.CUSTOMER)) {
            throw new ValidationError(
                'O Customer requer um User existente com a role Customer.'
            );
        }

        const customer = new Customer({
            customerNumber: await this.customerNumberGenerator.nextCustomerNumber(),
            userId,
            phoneNumber,
            addresses
        });

        // Only an explicit opt-in grants consent; the default stays withdrawn.
        if (marketingConsent === true) {
            customer.changeMarketingConsent(true);
        }

        // Restrictions are only accepted together with explicit consent (GDP01).
        if (dietaryConsent === true) {
            customer.changeDietaryConsent(true);
        }

        customer.update({ dietaryRestrictions });

        return this.customerRepository.create(customer.toData());
    }
}

module.exports = RegisterCustomerService;