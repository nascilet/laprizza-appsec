const express = require('express');

const validate = require('../middleware/validate.middleware');

const {
    createProductCategorySchema,
    updateProductCategorySchema,
    listProductCategoriesSchema,
    productCategoryIdSchema
} = require('../validators/productCategory.validator');

function createProductCategoryRoutes(productCategoryController, routeGuards) {
    const router = express.Router();

    router.post(
        '/product-categories',
        routeGuards.authenticate,
        routeGuards.authorize('Manager'),
        validate({
            body: createProductCategorySchema
        }),
        productCategoryController.create
    );

    router.get(
        '/product-categories',
        routeGuards.authenticate,
        routeGuards.authorize('Manager'),
        validate({
            query: listProductCategoriesSchema
        }),
        productCategoryController.list
    );

    router.get(
        '/product-categories/:code',
        routeGuards.authenticate,
        routeGuards.authorize('Manager'),
        validate({
            params: productCategoryIdSchema
        }),
        productCategoryController.getById
    );

    router.patch(
        '/product-categories/:code',
        routeGuards.authenticate,
        routeGuards.authorize('Manager'),
        validate({
            params: productCategoryIdSchema,
            body: updateProductCategorySchema
        }),
        productCategoryController.update
    );

    router.delete(
        '/product-categories/:code',
        routeGuards.authenticate,
        routeGuards.authorize('Manager'),
        validate({
            params: productCategoryIdSchema
        }),
        productCategoryController.delete
    );

    return router;
}

module.exports = createProductCategoryRoutes;
