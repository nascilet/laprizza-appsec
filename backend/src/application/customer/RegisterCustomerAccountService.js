const { ROLES } = require('../../domain/user/Role');

class RegisterCustomerAccountService {
    constructor(
        registerUserService,
        registerCustomerService
    ) {
        if (!registerUserService || !registerCustomerService) {
            throw new Error(
                'RegisterCustomerAccountService requer ' +
                'RegisterUserService e RegisterCustomerService.'
            );
        }

        this.registerUserService = registerUserService;
        this.registerCustomerService = registerCustomerService;
    }

    async execute({
        name,
        email,
        password,
        phoneNumber,
        dietaryRestrictions = [],
        addresses = [],
        marketingConsent = false,
        dietaryConsent = false
    }) {
        const user = await this.registerUserService.execute({
            name,
            email,
            password,
            role: ROLES.CUSTOMER,
            active: false,
            sendActivationInvitation: true
        });

        const customer = await this.registerCustomerService.execute({
            userId: user.id,
            phoneNumber,
            dietaryRestrictions,
            addresses,
            marketingConsent,
            dietaryConsent
        });

        return {
            user,
            customer
        };
    }
}

module.exports = RegisterCustomerAccountService;
