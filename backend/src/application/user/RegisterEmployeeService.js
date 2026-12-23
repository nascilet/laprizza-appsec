const { ROLES } = require('../../domain/user/Role');

class RegisterEmployeeService {
    constructor(registerUserService) {
        if (!registerUserService) {
            throw new Error(
                'RegisterEmployeeService requer RegisterUserService.'
            );
        }

        this.registerUserService = registerUserService;
    }

    async execute({ name, email, password }) {
        return this.registerUserService.execute({
            name,
            email,
            password,
            role: ROLES.STAFF,
            active: false
        });
    }
}

module.exports = RegisterEmployeeService;
