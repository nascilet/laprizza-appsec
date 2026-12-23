const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    supplierScenarioIdParams,
    searchSupplierScenariosQuery,
    previewSupplierScenarioBody,
    confirmSupplierScenarioBody,
    reviseSupplierScenarioBody
} = require('../validators/supplier.validator');
const { ROLES } = require('../../domain/user/Role');

// WEB07 / Table 1: import, inspect, and confirm supplier scenarios (Manager).
function createSupplierScenarioRoutes(supplierScenarioController, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];

    router.get(
        '/',
        ...managerOnly,
        validate({ query: searchSupplierScenariosQuery }),
        supplierScenarioController.list
    );

    // Validates an imported JSON without saving it.
    router.post(
        '/preview',
        ...managerOnly,
        validate({ body: previewSupplierScenarioBody }),
        supplierScenarioController.preview
    );

    router.post(
        '/',
        ...managerOnly,
        validate({ body: confirmSupplierScenarioBody }),
        supplierScenarioController.create
    );

    router.get(
        '/:id',
        ...managerOnly,
        validate({ params: supplierScenarioIdParams }),
        supplierScenarioController.getById
    );

    router.put(
        '/:id',
        ...managerOnly,
        validate({ params: supplierScenarioIdParams, body: reviseSupplierScenarioBody }),
        supplierScenarioController.revise
    );

    router.delete(
        '/:id',
        ...managerOnly,
        validate({ params: supplierScenarioIdParams }),
        supplierScenarioController.delete
    );

    return router;
}

module.exports = createSupplierScenarioRoutes;
