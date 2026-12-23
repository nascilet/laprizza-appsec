
'use strict';

const express = require('express');

const validate = require('../middleware/validate.middleware');

const sharedResourceValidator = require(
    '../validators/sharedResource.validator'
);

function createSharedResourceRoutes(
    controller,
    routeGuards,
    uploadMiddleware
) {
    const router = express.Router();

    const administratorOnly = routeGuards.authorize(
        'Administrator'
    );

    router.get(
        '/',
        routeGuards.authenticate,
        controller.getAll
    );

    router.get(
        '/:id',
        routeGuards.authenticate,
        validate({
            params: sharedResourceValidator.resourceId
        }),
        controller.download
    );

    router.post(
        '/',
        routeGuards.authenticate,
        administratorOnly,
        uploadMiddleware,
        validate({
            body: sharedResourceValidator.resourceCategory
        }),
        controller.upload
    );

    router.delete(
        '/:id',
        routeGuards.authenticate,
        administratorOnly,
        validate({
            params: sharedResourceValidator.resourceId
        }),
        controller.delete
    );

    return router;
}

module.exports = createSharedResourceRoutes;
