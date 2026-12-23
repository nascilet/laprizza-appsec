const express = require('express');

const validate = require('../middleware/validate.middleware');

const { ROLES } = require('../../domain/user/Role');

const {
    registerCustomerAccountSchema,
    loginUserSchema,
    updateUserStatusSchema,
    updateCurrentUserSchema,
    manageUserRolesSchema,
    userIdParamsSchema
} = require('../validators/user.validator');

function createUserRoutes(userController, routeGuards) {
    const router = express.Router();

    function asyncHandler(handler) {
        return (req, res, next) => {
            Promise.resolve(
                handler(req, res, next)
            ).catch(next);
        };
    }

    router.post(
        '/auth/register',
        validate({
            body: registerCustomerAccountSchema
        }),
        asyncHandler(
            userController.registerCustomer.bind(userController)
        )
    );

    router.post(
        '/auth/login',
        // AA09: every login attempt, without the email or the password.
        routeGuards.auditAuthentication('LOGIN_PASSWORD'),
        validate({
            body: loginUserSchema
        }),
        asyncHandler(
            userController.login.bind(userController)
        )
    );

    router.get(
        '/users/me',
        routeGuards.authenticate,
        asyncHandler(
            userController.getCurrentUser.bind(userController)
        )
    );

    // WEB02: "My details" - the signed-in user changes their own name.
    router.patch(
        '/users/me',
        routeGuards.authenticate,
        validate({
            body: updateCurrentUserSchema
        }),
        asyncHandler(
            userController.updateCurrentUser.bind(userController)
        )
    );

    router.get(
        '/auth/csrf',
        routeGuards.authenticate,
        asyncHandler(
            userController.getCsrfToken.bind(userController)
        )
    );

    router.post(
        '/auth/logout',
        routeGuards.authenticate,
        asyncHandler(
            userController.logout.bind(userController)
        )
    );

    router.get(
        '/users',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.ADMINISTRATOR),
        asyncHandler(
            userController.list.bind(userController)
        )
    );

    router.get(
        '/users/:id',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.ADMINISTRATOR),
        validate({
            params: userIdParamsSchema
        }),
        asyncHandler(
            userController.getById.bind(userController)
        )
    );

    router.patch(
        '/users/:id/status',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.ADMINISTRATOR),
        // AA09: account activation and deactivation.
        routeGuards.audit({
            action: 'ACCOUNT_STATUS_CHANGED',
            targetType: 'user',
            targetId: req => req.params.id,
            details: req => ({ active: req.body?.active })
        }),
        validate({
            params: userIdParamsSchema,
            body: updateUserStatusSchema
        }),
        asyncHandler(
            userController.updateStatus.bind(userController)
        )
    );

    router.patch(
        '/users/:id/roles',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.ADMINISTRATOR),
        // AA09: role assignment and removal.
        routeGuards.audit({
            action: 'ROLES_CHANGED',
            targetType: 'user',
            targetId: req => req.params.id,
            details: req => ({ roles: req.body?.roles })
        }),
        validate({
            params: userIdParamsSchema,
            body: manageUserRolesSchema
        }),
        asyncHandler(
            userController.updateRoles.bind(userController)
        )
    );

    return router;
}

module.exports = createUserRoutes;