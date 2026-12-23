const express = require('express');

const validate = require('../middleware/validate.middleware');
const {
    supplierIdParams,
    searchSuppliersQuery,
    createSupplierBody,
    updateSupplierBody
} = require('../validators/supplier.validator');
const { ROLES } = require('../../domain/user/Role');

// Table 1: supplier data is managed by the LaPrizza Manager only.
function createSupplierRoutes(supplierController, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];

    router.get('/', ...managerOnly, validate({ query: searchSuppliersQuery }), supplierController.list);

    router.post('/', ...managerOnly, validate({ body: createSupplierBody }), supplierController.create);

    router.get('/:id', ...managerOnly, validate({ params: supplierIdParams }), supplierController.getById);

    router.patch(
        '/:id',
        ...managerOnly,
        validate({ params: supplierIdParams, body: updateSupplierBody }),
        supplierController.update
    );

    router.delete('/:id', ...managerOnly, validate({ params: supplierIdParams }), supplierController.delete);

    return router;
}

module.exports = createSupplierRoutes;
