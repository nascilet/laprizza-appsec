const ConflictError = require('../errors/ConflictError');
const ValidationError = require('../errors/ValidationError');
const DomainValidationError = require('../../domain/errors/DomainValidationError');
const Customer = require('../../domain/customer/Customer');
const User = require('../../domain/user/User');
const { ROLES } = require('../../domain/user/Role');

function withReason(error, reason) {
    error.reason = reason;
    return error;
}

function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

// AA02/AA03: first login with an external provider. The Customer account is
// created without a local password and is active at once, because the
// provider has already verified the identity: no invitation is needed
// (clarified by the teaching staff in the course forum).
class RegisterExternalCustomerService {
    constructor({
        userRepository,
        customerRepository,
        externalIdentityRepository,
        externalIdentityProvider,
        idGenerator,
        customerNumberGenerator,
        transactionManager
    }) {
        this.customerNumberGenerator = customerNumberGenerator;
        this.userRepository = userRepository;
        this.customerRepository = customerRepository;
        this.externalIdentityRepository = externalIdentityRepository;
        this.externalIdentityProvider = externalIdentityProvider;
        this.idGenerator = idGenerator;
        this.transactionManager = transactionManager;
    }

    async execute({ identity, phoneNumber }) {
        const email = normalizeEmail(identity.email);

        const user = new User({
            id: this.idGenerator.nextId(),
            name: identity.name || email.split('@')[0],
            email,
            externalOnly: true,
            roles: [ROLES.CUSTOMER],
            active: true,
            activatedAt: new Date()
        });

        const customer = await this.#buildCustomer(user.id, phoneNumber);

        await this.#ensureNotRegistered(identity, email);

        try {
            await this.transactionManager.runInTransaction(async transaction => {
                await this.userRepository.create(user, transaction);

                await this.customerRepository.create(customer.toData(), transaction);

                await this.externalIdentityRepository.create({
                    userId: user.id,
                    issuer: identity.issuer,
                    subject: identity.subject,
                    provider: this.externalIdentityProvider.name
                }, transaction);
            });
        } catch (error) {
            // A concurrent registration may have created the account meanwhile.
            if (error instanceof ConflictError) {
                throw withReason(error, 'account_exists');
            }

            throw error;
        }

        return {
            user: { id: user.id, roles: [...user.roles] }
        };
    }

    async #buildCustomer(userId, phoneNumber) {
        const customerNumber = await this.customerNumberGenerator.nextCustomerNumber();

        try {
            return new Customer({
                customerNumber,
                userId,
                phoneNumber,
                dietaryRestrictions: []
            });
        } catch (error) {
            if (error instanceof DomainValidationError) {
                throw withReason(new ValidationError(error.message), 'invalid_phone');
            }

            throw error;
        }
    }

    async #ensureNotRegistered(identity, email) {
        const [linked, existingUser] = await Promise.all([
            this.externalIdentityRepository.findByIssuerAndSubject(
                identity.issuer,
                identity.subject
            ),
            this.userRepository.findByEmail(email)
        ]);

        if (linked || existingUser) {
            throw withReason(
                new ConflictError('Já existe uma conta para esta identidade.'),
                'account_exists'
            );
        }
    }
}

module.exports = RegisterExternalCustomerService;
