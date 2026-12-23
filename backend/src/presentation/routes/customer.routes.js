const express = require('express');

const validate = require('../middleware/validate.middleware');

const { ROLES } = require('../../domain/user/Role');

const {
    updateCustomerSchema,
    updateMyCustomerSchema,
    marketingConsentSchema,
    customerIdParamsSchema,
    listCustomersQuerySchema
} = require('../validators/customer.validator');

function createCustomerRoutes(customerController, routeGuards) {
    const router = express.Router();

    router.get(
        '/me',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.CUSTOMER),
        customerController.getMe
    );

    router.patch(
        '/me',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.CUSTOMER),
        validate({ body: updateMyCustomerSchema }),
        customerController.updateMe
    );

    // Only the Customer changes their own consent; Managers cannot (Table 1).
    router.put(
        '/me/marketing-consent',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.CUSTOMER),
        validate({ body: marketingConsentSchema }),
        customerController.updateMyMarketingConsent
    );

    router.get(
        '/',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER),
        validate({ query: listCustomersQuerySchema }),
        customerController.list
    );

    // Same search with the filters in the body, so that names, emails and
    // phone numbers stay out of the URLs kept in access logs (GDP01).
    router.post(
        '/search',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER),
        validate({ body: listCustomersQuerySchema }),
        customerController.search
    );

    router.get(
        '/:customerNumber',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER),
        validate({ params: customerIdParamsSchema }),
        customerController.getById
    );

    router.patch(
        '/:customerNumber',
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER),
        validate({
            params: customerIdParamsSchema,
            body: updateCustomerSchema
        }),
        customerController.update
    );

    return router;
}

module.exports = createCustomerRoutes;