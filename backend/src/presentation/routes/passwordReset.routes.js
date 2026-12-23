const express = require('express');

const validate = require('../middleware/validate.middleware');

const {
    requestPasswordResetSchema,
    resetPasswordSchema
} = require('../validators/passwordReset.validator');

// AA01: públicas; protegidas pelo token de uso único enviado por email.
function createPasswordResetRoutes(passwordResetController) {
    const router = express.Router();

    function asyncHandler(handler) {
        return (req, res, next) => {
            Promise.resolve(
                handler(req, res, next)
            ).catch(next);
        };
    }

    router.post(
        '/auth/password-recovery',
        validate({
            body: requestPasswordResetSchema
        }),
        asyncHandler(
            passwordResetController.requestReset.bind(
                passwordResetController
            )
        )
    );

    router.post(
        '/auth/password-reset',
        validate({
            body: resetPasswordSchema
        }),
        asyncHandler(
            passwordResetController.resetPassword.bind(
                passwordResetController
            )
        )
    );

    return router;
}

module.exports = createPasswordResetRoutes;
