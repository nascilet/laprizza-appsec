const { ROLES } = require('../../domain/user/Role');

class RegisterAdministratorService {
    constructor(registerUserService) {
        if (!registerUserService) {
            throw new Error(
                'RegisterAdministratorService requer RegisterUserService.'
            );
        }

        this.registerUserService = registerUserService;
    }

    async execute({ name, email, password }) {
        return this.registerUserService.execute({
            name,
            email,
            password,
            role: ROLES.ADMINISTRATOR,
            active: false
        });
    }
}

module.exports = RegisterAdministratorService;