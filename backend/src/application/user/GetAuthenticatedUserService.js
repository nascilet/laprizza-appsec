// AA03/AA04: roles and status come from the back end, never from the session,
// so changes apply before the next protected operation.
class GetAuthenticatedUserService {
    constructor(userRepository) {
        if (!userRepository) {
            throw new Error('GetAuthenticatedUserService requer UserRepository.');
        }

        this.userRepository = userRepository;
    }

    async execute(userId) {
        const user = await this.userRepository.findById(userId);

        if (!user) {
            return null;
        }

        return {
            id: user.id,
            roles: [...user.roles],
            active: user.active
        };
    }
}

module.exports = GetAuthenticatedUserService;
