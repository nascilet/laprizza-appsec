const express = require('express');

const validate = require('../middleware/validate.middleware');
const { securityEventsQuery } = require('../validators/securityEvent.validator');
const { PERMISSIONS } = require('../../domain/user/Permission');

// AA09 (ADR-0037): only the Administrator reads the audit trail. Reading it is
// itself a guarded request, so a refused attempt is recorded (AA05).
function createSecurityEventRoutes(securityEventController, routeGuards) {
    const router = express.Router();

    router.get(
        '/',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_SECURITY_EVENTS),
        validate({ query: securityEventsQuery }),
        securityEventController.list
    );

    return router;
}

module.exports = createSecurityEventRoutes;
