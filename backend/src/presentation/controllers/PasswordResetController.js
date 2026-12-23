class PasswordResetController {
    constructor({
                    requestPasswordResetService,
                    resetPasswordService
                }) {
        if (!requestPasswordResetService || !resetPasswordService) {
            throw new Error(
                'PasswordResetController requer os serviços ' +
                'de recuperação de password.'
            );
        }

        this.requestPasswordResetService = requestPasswordResetService;
        this.resetPasswordService = resetPasswordService;
    }

    async requestReset(req, res) {
        await this.requestPasswordResetService.execute(req.body);

        return res.status(202).json({
            message:
                'Se existir uma conta ativa com este email, ' +
                'vais receber um link para definir uma nova password.'
        });
    }

    async resetPassword(req, res) {
        const result = await this.resetPasswordService.execute(req.body);

        return res.status(200).json(result);
    }
}

module.exports = PasswordResetController;
