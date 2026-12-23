const NotFoundError = require('../errors/NotFoundError');
const User = require('../../domain/user/User');

/**
 * A signed-in user changes the name they go by (WEB02: "My details"). The
 * email identifies the account (login, password reset, Google link, AA02),
 * so it is not changed here.
 */
class UpdateOwnNameService {
    constructor(userRepository) {
        if (!userRepository) {
            throw new Error('UpdateOwnNameService requer um UserRepository.');
        }

        this.userRepository = userRepository;
    }

    async execute(userId, name) {
        // The domain rule of the name, as at registration.
        const newName = User.normalizeName(name);

        const updated = await this.userRepository.updateName(userId, newName);

        if (!updated) {
            throw new NotFoundError('Utilizador não encontrado.');
        }

        return updated;
    }
}

module.exports = UpdateOwnNameService;
