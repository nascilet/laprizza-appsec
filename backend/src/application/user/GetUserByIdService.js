const { isOpaqueId } = require('../../domain/shared/identity');
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');

class GetUserByIdService {
    constructor(userRepository) {
        if (!userRepository) {
            throw new Error(
                'GetUserByIdService requer um UserRepository.'
            );
        }

        this.userRepository = userRepository;
    }

    async execute(id) {
        if (typeof id !== 'string' || !isOpaqueId(id)) {
            throw new ValidationError('Identificador de utilizador inválido.');
        }

        const user = await this.userRepository.findById(id);

        if (!user) {
            throw new NotFoundError('Utilizador não encontrado.');
        }

        return user;
    }
}

module.exports = GetUserByIdService;
