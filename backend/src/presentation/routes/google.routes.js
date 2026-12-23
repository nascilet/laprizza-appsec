'use strict';

const express = require('express');

function createGoogleRoutes(googleAuthController) {
    const router = express.Router();

    router.get('/auth/google/registration', googleAuthController.getPendingRegistration);
    router.post('/auth/google/registration', googleAuthController.completeRegistration);
    router.post('/auth/google/activation', googleAuthController.startActivation);
    router.get('/auth/google/status', googleAuthController.getLinkStatus);
    router.get('/auth/google', googleAuthController.startLogin);
    router.post('/auth/google/link', googleAuthController.startLink);
    router.get('/auth/google/callback', googleAuthController.callback);

    return router;
}

module.exports = createGoogleRoutes;
