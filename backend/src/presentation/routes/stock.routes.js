
const express = require('express');

const validate =
    require('../middleware/validate.middleware');

const {
    stockProductIdParams,
    stockAdjustmentBody,
    searchStockQuery
} = require('../validators/stock.validator');

const { ROLES } =
    require('../../domain/user/Role');

function createStockRouter(stockController, routeGuards) {
    const router = express.Router();

    const asyncHandler = fn => (req, res, next) =>
        Promise.resolve(
            fn(req, res, next)
        ).catch(next);

    router.use(
        routeGuards.authenticate,
        routeGuards.authorize(ROLES.MANAGER)
    );

    router.get(
        '/',
        validate({
            query: searchStockQuery
        }),
        asyncHandler(stockController.list)
    );

    router.get(
        '/:productId',
        validate({
            params: stockProductIdParams
        }),
        asyncHandler(stockController.getById)
    );

    router.patch(
        '/:productId/increase',
        validate({
            params: stockProductIdParams,
            body: stockAdjustmentBody
        }),
        asyncHandler(stockController.increase)
    );

    router.patch(
        '/:productId/decrease',
        validate({
            params: stockProductIdParams,
            body: stockAdjustmentBody
        }),
        asyncHandler(stockController.decrease)
    );

    return router;
}

module.exports = createStockRouter;
