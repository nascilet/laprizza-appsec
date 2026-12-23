const express = require('express');

const validate = require('../middleware/validate.middleware');
const { PERMISSIONS } = require('../../domain/user/Permission');
const {
    orderRequestBody,
    orderIdParams,
    listOrdersQuery,
    markerCodeParams,
    releaseMarkerBody
} = require('../validators/order.validator');

// Quote and submission are public: guests order without an account (AA08).
function createOrderRoutes(orderController, routeGuards, rateLimit) {
    const router = express.Router();

    router.post(
        '/orders/quote',
        rateLimit.quote,
        routeGuards.optionalAuthenticate,
        validate({ body: orderRequestBody }),
        orderController.quote
    );

    router.post(
        '/orders',
        rateLimit.submission,
        routeGuards.optionalAuthenticate,
        validate({ body: orderRequestBody }),
        orderController.submit
    );

    router.get(
        '/orders',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_ORDERS_AND_QUEUE),
        validate({ query: listOrdersQuery }),
        orderController.list
    );

    router.get(
        '/orders/:orderId',
        routeGuards.optionalAuthenticate,
        validate({ params: orderIdParams }),
        orderController.getById
    );

    router.get(
        '/customers/me/orders',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.VIEW_OWN_ORDER),
        orderController.listMine
    );

    router.post(
        '/delivery-markers/:markerCode/release',
        routeGuards.authenticate,
        routeGuards.requirePermission(PERMISSIONS.RELEASE_DELIVERY_MARKER),
        validate({ params: markerCodeParams, body: releaseMarkerBody }),
        orderController.releaseMarker
    );

    return router;
}

module.exports = createOrderRoutes;
