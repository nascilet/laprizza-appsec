class UserController {
    constructor({
                    registerCustomerAccountService,
                    loginUserService,
                    listUsersService,
                    getUserByIdService,
                    updateUserStatusService,
                    manageUserRolesService,
                    updateOwnNameService,
                    sessionManager
                }) {
        this.registerCustomerAccountService =
            registerCustomerAccountService;

        this.loginUserService = loginUserService;
        this.listUsersService = listUsersService;
        this.getUserByIdService = getUserByIdService;
        this.updateUserStatusService = updateUserStatusService;
        this.manageUserRolesService = manageUserRolesService;
        this.updateOwnNameService = updateOwnNameService;
        this.sessionManager = sessionManager;
    }

    async registerCustomer(req, res) {
        const result =
            await this.registerCustomerAccountService.execute(
                req.body
            );

        return res.status(201).json(result);
    }

    async login(req, res) {
        const existing = await this.sessionManager.verify(req);

        if (existing) {
            return res.status(409).json({
                message:
                    'Termina a sessão atual antes de entrar noutra conta.'
            });
        }

        const user = await this.loginUserService.execute(
            req.body
        );

        this.sessionManager.issue(res, user);

        return res.status(200).json({
            id: user.id,
            roles: user.roles
        });
    }

    async getCurrentUser(req, res) {
        const user = await this.getUserByIdService.execute(
            req.auth.userId
        );

        return res.status(200).json({
            id: user.id,
            name: user.name ?? null,
            email: user.email,
            roles: user.roles
        });
    }

    // The signed-in user changes their own name.
    async updateCurrentUser(req, res) {
        const user = await this.updateOwnNameService.execute(
            req.auth.userId,
            req.body.name
        );

        return res.status(200).json({
            id: user.id,
            name: user.name ?? null,
            email: user.email,
            roles: user.roles
        });
    }

    getCsrfToken(req, res) {
        return res.status(200).json({
            csrfToken: this.sessionManager.createCsrfToken(
                req.auth.tokenPayload
            )
        });
    }

    async logout(req, res) {
        await this.sessionManager.revoke(req.auth.tokenPayload);

        this.sessionManager.clear(res);

        return res.status(200).json({
            message: 'Sessão terminada com sucesso.'
        });
    }

    async list(req, res) {
        const users = await this.listUsersService.execute();

        return res.status(200).json({
            count: users.length,
            users
        });
    }

    async getById(req, res) {
        const user = await this.getUserByIdService.execute(
            req.params.id
        );

        return res.status(200).json(user);
    }

    async updateStatus(req, res) {
        const user = await this.updateUserStatusService.execute(
            req.params.id,
            req.body.active
        );

        return res.status(200).json(user);
    }

    async updateRoles(req, res) {
        const user = await this.manageUserRolesService.execute(
            req.params.id,
            req.body.roles,
            req.auth.userId,
            { phoneNumber: req.body.phoneNumber }
        );

        return res.status(200).json(user);
    }
}

module.exports = UserController;
