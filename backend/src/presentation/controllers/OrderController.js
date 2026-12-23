'use strict';

const ACCESS_TOKEN_HEADER = 'X-Order-Access-Token';

function workItemSummary(workItem) {
    return {
        id: workItem.id,
        lineNo: workItem.lineNo,
        unitIndex: workItem.unitIndex,
        status: workItem.status,
        acceptanceSequence: workItem.acceptanceSequence
    };
}

function orderResponse(order, workItems) {
    return { ...order.toJSON(), pizzas: workItems.map(workItemSummary) };
}

class OrderController {
    constructor({
        quoteOrderService,
        submitOrderService,
        resolveOrderClientService,
        getOrderService,
        listOrdersService,
        releaseDeliveryMarkerService
    }) {
        this.quoteOrderService = quoteOrderService;
        this.submitOrderService = submitOrderService;
        this.resolveOrderClientService = resolveOrderClientService;
        this.getOrderService = getOrderService;
        this.listOrdersService = listOrdersService;
        this.releaseDeliveryMarkerService = releaseDeliveryMarkerService;

        this.quote = this.quote.bind(this);
        this.submit = this.submit.bind(this);
        this.getById = this.getById.bind(this);
        this.list = this.list.bind(this);
        this.listMine = this.listMine.bind(this);
        this.releaseMarker = this.releaseMarker.bind(this);
    }

    async quote(req, res, next) {
        try {
            return res.status(200).json(await this.quoteOrderService.execute(req.body));
        } catch (error) {
            return next(error);
        }
    }

    // 201 for a new order, 200 when the same submission is repeated.
    async submit(req, res, next) {
        try {
            const client = await this.resolveOrderClientService.execute(req.auth);
            const { order, workItems, created, accessToken } = await this.submitOrderService.execute(
                { ...req.body, idempotencyKey: req.get('Idempotency-Key') },
                { client }
            );

            const body = orderResponse(order, workItems);

            if (accessToken) {
                body.accessToken = accessToken;
            }

            return res.status(created ? 201 : 200).json(body);
        } catch (error) {
            return next(error);
        }
    }

    async getById(req, res, next) {
        try {
            const { order, workItems } = await this.getOrderService.execute(req.params.orderId, {
                auth: req.auth,
                accessToken: req.get(ACCESS_TOKEN_HEADER) ?? null
            });

            return res.status(200).json(orderResponse(order, workItems));
        } catch (error) {
            return next(error);
        }
    }

    async list(req, res, next) {
        try {
            const { status, marker, from, to, limit } = req.query;
            const orders = await this.listOrdersService.execute({
                status: status ?? null,
                markerCode: marker ?? null,
                from: from ? new Date(from) : null,
                to: to ? new Date(to) : null,
                limit: limit ? Number(limit) : undefined
            });

            return res.status(200).json(orders.map(order => order.toJSON()));
        } catch (error) {
            return next(error);
        }
    }

    async listMine(req, res, next) {
        try {
            const orders = await this.listOrdersService.executeForCustomer(req.auth.userId);

            return res.status(200).json(orders.map(order => order.toJSON()));
        } catch (error) {
            return next(error);
        }
    }

    async releaseMarker(req, res, next) {
        try {
            const assignment = await this.releaseDeliveryMarkerService.execute(
                { markerCode: req.params.markerCode, reason: req.body.reason },
                { userId: req.auth.userId }
            );

            return res.status(200).json(assignment.toJSON());
        } catch (error) {
            return next(error);
        }
    }
}

OrderController.ACCESS_TOKEN_HEADER = ACCESS_TOKEN_HEADER;

module.exports = OrderController;
