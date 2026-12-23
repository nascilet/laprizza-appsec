const NotFoundError = require('../errors/NotFoundError');
const { isOpaqueId } = require('../../domain/shared/identity');
const ValidationError = require('../errors/ValidationError');
const DomainValidationError = require('../../domain/errors/DomainValidationError');
const Customer = require('../../domain/customer/Customer');
const {
    ROLES,
    isValidRole
} = require('../../domain/user/Role');

// A user with the Customer role always has a customer record (clarified by the
// teaching staff in the course forum). When the role is given to an account
// without one (e.g. an employee), the Administrator provides the phone number
// and the record is created in the same transaction as the role change.
class ManageUserRolesService {
    constructor({
        userRepository,
        customerRepository,
        customerNumberGenerator,
        transactionManager
    } = {}) {
        if (!userRepository) {
            throw new Error(
                'ManageUserRolesService requer um UserRepository.'
            );
        }

        this.userRepository = userRepository;
        this.customerRepository = customerRepository;
        this.customerNumberGenerator = customerNumberGenerator;
        this.transactionManager = transactionManager;
    }

    async execute(id, roles, requestingUserId, { phoneNumber } = {}) {
        if (!isOpaqueId(id)) {
            throw new ValidationError(
                'Identificador de utilizador inválido.'
            );
        }

        if (
            !Array.isArray(roles) ||
            roles.length === 0 ||
            !roles.every(
                role =>
                    typeof role === 'string' &&
                    isValidRole(role)
            ) ||
            new Set(roles).size !== roles.length
        ) {
            throw new ValidationError(
                'Indica uma lista de roles válidas, sem duplicados.'
            );
        }

        const user = await this.userRepository.findById(id);

        if (!user) {
            throw new NotFoundError(
                'Utilizador não encontrado.'
            );
        }

        // A plataforma nunca pode ficar sem um Administrator ativo.
        const isRemovingAdministrator =
            user.active &&
            user.roles.includes(ROLES.ADMINISTRATOR) &&
            !roles.includes(ROLES.ADMINISTRATOR);

        if (isRemovingAdministrator) {
            const otherActiveAdministrators =
                await this.userRepository.countActiveUsersWithRoleExcept(
                    id,
                    ROLES.ADMINISTRATOR
                );

            if (otherActiveAdministrators === 0) {
                throw new ValidationError(
                    'Não podes remover a role do último Administrator ativo.'
                );
            }
        }

        const customer = await this.#customerRecordToCreate(
            user,
            roles,
            phoneNumber
        );

        const updatedUser = customer
            ? await this.transactionManager.runInTransaction(
                async transaction => {
                    const saved = await this.userRepository.updateRoles(
                        id,
                        roles,
                        transaction
                    );

                    await this.customerRepository.create(
                        customer.toData(),
                        transaction
                    );

                    return saved;
                }
            )
            : await this.userRepository.updateRoles(id, roles);

        if (!updatedUser) {
            throw new NotFoundError(
                'Utilizador não encontrado.'
            );
        }

        return updatedUser;
    }

    // Returns the customer record to create when the Customer role is being
    // added to an account that has none; null otherwise.
    async #customerRecordToCreate(user, roles, phoneNumber) {
        const addsCustomerRole =
            roles.includes(ROLES.CUSTOMER) &&
            !user.roles.includes(ROLES.CUSTOMER);

        if (
            !addsCustomerRole ||
            await this.customerRepository.findByUserId(user.id)
        ) {
            return null;
        }

        if (typeof phoneNumber !== 'string' || !phoneNumber.trim()) {
            throw new ValidationError(
                'Indica o telefone para criar a ficha de cliente desta conta.'
            );
        }

        const customerNumber = await this.customerNumberGenerator.nextCustomerNumber();

        try {
            return new Customer({
                customerNumber,
                userId: user.id,
                phoneNumber: phoneNumber.trim(),
                dietaryRestrictions: []
            });
        } catch (error) {
            if (error instanceof DomainValidationError) {
                throw new ValidationError(error.message);
            }

            throw error;
        }
    }
}

module.exports = ManageUserRolesService;
