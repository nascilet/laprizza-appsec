const { isOpaqueId } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');
const { ROLES } = require('../../domain/user/Role');

class UpdateUserStatusService {
    constructor(userRepository) {
        if (!userRepository) {
            throw new Error(
                'UpdateUserStatusService requer um UserRepository.'
            );
        }

        this.userRepository = userRepository;
    }

    async execute(id, active) {
        if (
            typeof id !== 'string' ||
            !isOpaqueId(id)
        ) {
            throw new ValidationError(
                'Identificador de utilizador inválido.'
            );
        }

        if (typeof active !== 'boolean') {
            throw new ValidationError(
                'O campo active tem de ser true ou false.'
            );
        }

        const user = await this.userRepository.findById(id);

        if (!user) {
            throw new NotFoundError(
                'Utilizador não encontrado.'
            );
        }

        // A plataforma nunca pode ficar sem um Administrator ativo.
        const isDeactivatingAdministrator =
            user.active &&
            !active &&
            user.roles.includes(ROLES.ADMINISTRATOR);

        if (isDeactivatingAdministrator) {
            const otherActiveAdministrators =
                await this.userRepository.countActiveUsersWithRoleExcept(
                    id,
                    ROLES.ADMINISTRATOR
                );

            if (otherActiveAdministrators === 0) {
                throw new ValidationError(
                    'Não podes desativar o último Administrator ativo.'
                );
            }
        }

        const updatedUser =
            await this.userRepository.updateStatus(id, active);

        if (!updatedUser) {
            throw new NotFoundError(
                'Utilizador não encontrado.'
            );
        }

        return updatedUser;
    }
}

module.exports = UpdateUserStatusService;