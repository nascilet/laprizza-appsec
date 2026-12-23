
const express = require('express');

const validate =
    require('../middleware/validate.middleware');

const {
    productIdParams,
    createProductBody,
    updateProductBody,
    searchProductsQuery
} = require('../validators/product.validator');

const { ROLES } = require('../../domain/user/Role');

function createProductRouter(productController, routeGuards) {
    const router = express.Router();

    router.use(
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER)
    );

    router.post(
        '/',
        validate({ body: createProductBody }),
        productController.create
    );

    router.get(
        '/',
        validate({ query: searchProductsQuery }),
        productController.list
    );

    router.patch(
        '/:id/activate',
        validate({ params: productIdParams }),
        productController.activate
    );

    router.patch(
        '/:id/deactivate',
        validate({ params: productIdParams }),
        productController.deactivate
    );

    router.get(
        '/:id',
        validate({ params: productIdParams }),
        productController.getById
    );

    router.patch(
        '/:id',
        validate({
            params: productIdParams,
            body: updateProductBody
        }),
        productController.update
    );

    return router;
}

module.exports = createProductRouter;
