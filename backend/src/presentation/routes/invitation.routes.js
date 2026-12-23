'use strict';

const express = require('express');

const validate = require('../middleware/validate.middleware');

const {
    createInvitationSchema,
    acceptInvitationSchema,
    invitationIdSchema
} = require('../validators/invitation.validator');

const { ROLES } = require('../../domain/user/Role');

function createInvitationRoutes(invitationController, routeGuards) {
    const router = express.Router();

    // Public: must be registered before the guards below.
    router.post(
        '/accept',
        validate({
            body: acceptInvitationSchema
        }),
        invitationController.accept
    );

    router.use(routeGuards.authenticate);
    router.use(routeGuards.authorize(ROLES.ADMINISTRATOR));

    router.get(
        '/',
        invitationController.list
    );

    router.post(
        '/',
        validate({
            body: createInvitationSchema
        }),
        invitationController.create
    );

    router.post(
        '/:id/resend',
        validate({
            params: invitationIdSchema
        }),
        invitationController.resend
    );

    router.patch(
        '/:id/revoke',
        validate({
            params: invitationIdSchema
        }),
        invitationController.revoke
    );

    return router;
}

module.exports = createInvitationRoutes;