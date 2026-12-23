const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    allergenIdParams,
    searchAllergensQuery,
    allergenBody,
    createAllergenBody
} = require('../validators/allergen.validator');
const { ROLES } = require('../../domain/user/Role');

function createAllergenRoutes(allergenController, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];

    router.post(
        '/allergens',
        ...managerOnly,
        validate({ body: createAllergenBody }),
        allergenController.create
    );

    router.get(
        '/allergens',
        ...managerOnly,
        validate({ query: searchAllergensQuery }),
        allergenController.list
    );

    router.get(
        '/allergens/:code',
        ...managerOnly,
        validate({ params: allergenIdParams }),
        allergenController.getById
    );

    router.patch(
        '/allergens/:code',
        ...managerOnly,
        validate({ params: allergenIdParams, body: allergenBody }),
        allergenController.update
    );

    router.delete(
        '/allergens/:code',
        ...managerOnly,
        validate({ params: allergenIdParams }),
        allergenController.delete
    );

    return router;
}

module.exports = createAllergenRoutes;
