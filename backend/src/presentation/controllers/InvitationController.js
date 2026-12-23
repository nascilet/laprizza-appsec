'use strict';

class InvitationController {
    constructor({
        createInvitationService,
        listInvitationsService,
        resendInvitationService,
        revokeInvitationService,
        acceptInvitationService
    }) {
        if (
            !createInvitationService ||
            !listInvitationsService ||
            !resendInvitationService ||
            !revokeInvitationService ||
            !acceptInvitationService
        ) {
            throw new Error(
                'InvitationController requer todos os serviços de convites.'
            );
        }

        this.createInvitationService = createInvitationService;
        this.listInvitationsService = listInvitationsService;
        this.resendInvitationService = resendInvitationService;
        this.revokeInvitationService = revokeInvitationService;
        this.acceptInvitationService = acceptInvitationService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.resend = this.resend.bind(this);
        this.revoke = this.revoke.bind(this);
        this.accept = this.accept.bind(this);
    }

    async create(req, res, next) {
        try {
            const result = await this.createInvitationService.execute({
                email: req.body.email,
                requestingUserId: req.auth.userId
            });

            return res.status(201).json({
                success: true,
                message: result.message,
                data: result
            });
        } catch (error) {
            return next(error);
        }
    }

    async list(req, res, next) {
        try {
            const invitations =
                await this.listInvitationsService.execute();

            return res.status(200).json({
                success: true,
                data: invitations
            });
        } catch (error) {
            return next(error);
        }
    }

    async resend(req, res, next) {
        try {
            const result = await this.resendInvitationService.execute({
                invitationId: req.params.id,
                requestingUserId: req.auth.userId
            });

            return res.status(200).json({
                success: true,
                message: result.message,
                data: result
            });
        } catch (error) {
            return next(error);
        }
    }

    async revoke(req, res, next) {
        try {
            const result = await this.revokeInvitationService.execute({
                invitationId: req.params.id,
                requestingUserId: req.auth.userId
            });

            return res.status(200).json({
                success: true,
                message: 'Convite revogado com sucesso.',
                data: result
            });
        } catch (error) {
            return next(error);
        }
    }

    async accept(req, res, next) {
        try {
            const result = await this.acceptInvitationService.execute({
                token: req.body.token,
                password: req.body.password
            });

            return res.status(200).json({
                success: true,
                message: 'Conta ativada com sucesso.',
                data: result
            });
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = InvitationController;
