const { ROLES } = require('../../domain/user/Role');

class RegisterManagerService {
    constructor(registerUserService) {
        if (!registerUserService) {
            throw new Error(
                'RegisterManagerService requer RegisterUserService.'
            );
        }

        this.registerUserService = registerUserService;
    }

    async execute({ name, email, password }) {
        return this.registerUserService.execute({
            name,
            email,
            password,
            role: ROLES.MANAGER,
            active: false
        });
    }
}

module.exports = RegisterManagerService;
