const express = require('express');

const validate = require('../middleware/validate.middleware');
const productImageUpload = require('../middleware/productImageUpload.middleware');
const { productIdParams } = require('../validators/product.validator');
const { ROLES } = require('../../domain/user/Role');

// Product pictures. Mounted at /api: the Manager sets or removes them, and
// anyone can see them, since the catalogue is public.
function createProductImageRoutes(productImageController, routeGuards) {
    const router = express.Router();

    const managerOnly = [routeGuards.authenticate, routeGuards.authorize(ROLES.MANAGER)];

    router.put(
        '/products/:id/image',
        ...managerOnly,
        validate({ params: productIdParams }),
        productImageUpload,
        productImageController.upload
    );

    router.delete(
        '/products/:id/image',
        ...managerOnly,
        validate({ params: productIdParams }),
        productImageController.remove
    );

    router.get(
        '/catalogue/products/:id/image/thumbnail',
        validate({ params: productIdParams }),
        productImageController.thumbnail
    );

    router.get(
        '/catalogue/products/:id/image',
        validate({ params: productIdParams }),
        productImageController.get
    );

    return router;
}

module.exports = createProductImageRoutes;
