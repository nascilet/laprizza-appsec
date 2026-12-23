
class ListUsersService {
    constructor(userRepository) {
        if (!userRepository) {
            throw new Error(
                'ListUsersService requer um UserRepository.'
            );
        }

        this.userRepository = userRepository;
    }

    async execute() {
        return this.userRepository.findAll();
    }
}

module.exports = ListUsersService;
