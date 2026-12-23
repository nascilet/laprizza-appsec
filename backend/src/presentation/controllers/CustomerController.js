
class CustomerController {
    constructor({
        registerCustomerAccountService,
        updateCustomerService,
        updateMyCustomerProfileService,
        getCustomerByIdService,
        getMyCustomerProfileService,
        listCustomersService,
        updateMyMarketingConsentService
    }) {
        this.registerCustomerAccountService =
            registerCustomerAccountService;

        this.updateCustomerService = updateCustomerService;
        this.updateMyCustomerProfileService =
            updateMyCustomerProfileService;

        this.getCustomerByIdService = getCustomerByIdService;
        this.getMyCustomerProfileService =
            getMyCustomerProfileService;

        this.listCustomersService = listCustomersService;
        this.updateMyMarketingConsentService =
            updateMyMarketingConsentService;

        this.register = this.register.bind(this);
        this.update = this.update.bind(this);
        this.updateMe = this.updateMe.bind(this);
        this.getById = this.getById.bind(this);
        this.getMe = this.getMe.bind(this);
        this.list = this.list.bind(this);
        this.search = this.search.bind(this);
        this.updateMyMarketingConsent =
            this.updateMyMarketingConsent.bind(this);
    }

    async updateMyMarketingConsent(req, res, next) {
        try {
            const customer =
                await this.updateMyMarketingConsentService.execute(
                    req.auth.userId,
                    req.body
                );

            return res.status(200).json(customer);
        } catch (error) {
            return next(error);
        }
    }

    async register(req, res, next) {
        try {
            const result =
                await this.registerCustomerAccountService.execute(
                    req.body
                );

            return res.status(201).json(result);
        } catch (error) {
            return next(error);
        }
    }

    async update(req, res, next) {
        try {
            const customer = await this.updateCustomerService.execute(
                req.params.customerNumber,
                req.body
            );

            return res.status(200).json(customer);
        } catch (error) {
            return next(error);
        }
    }

    async updateMe(req, res, next) {
        try {
            const customer =
                await this.updateMyCustomerProfileService.execute(
                    req.auth.userId,
                    req.body
                );

            return res.status(200).json(customer);
        } catch (error) {
            return next(error);
        }
    }

    async getById(req, res, next) {
        try {
            const customer = await this.getCustomerByIdService.execute(
                req.params.customerNumber
            );

            return res.status(200).json(customer);
        } catch (error) {
            return next(error);
        }
    }

    async getMe(req, res, next) {
        try {
            const customer =
                await this.getMyCustomerProfileService.execute(
                    req.auth.userId
                );

            return res.status(200).json(customer);
        } catch (error) {
            return next(error);
        }
    }

    async list(req, res, next) {
        return this.sendCustomers(req.query, res, next);
    }

    async search(req, res, next) {
        return this.sendCustomers(req.body ?? {}, res, next);
    }

    async sendCustomers({ name, email, phoneNumber }, res, next) {
        try {
            const customers = await this.listCustomersService.execute({
                name,
                email,
                phoneNumber
            });

            return res.status(200).json({
                count: customers.length,
                customers
            });
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = CustomerController;
