const OrderRepository = require('../../../application/interfaces/OrderRepository');
const Order = require('../../../domain/order/Order');
const OrderModel = require('../models/OrderModel');
const { withDuplicateKeyAsConflict } = require('../duplicateKey');
const ConflictError = require('../../../application/errors/ConflictError');
const saveVersioned = require('../versionedSave');

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new Order({
        id: document._id,
        orderNumber: document.orderNumber,
        client: {
            kind: document.client.kind,
            customerNumber: document.client.customerNumber ?? null,
            userId: document.client.userId ?? null,
            accessTokenHash: document.client.accessTokenHash ?? null
        },
        fulfilment: {
            type: document.fulfilment.type,
            markerCode: document.fulfilment.markerCode ?? null
        },
        items: document.items,
        status: document.status,
        confirmedAt: document.confirmedAt,
        readyAt: document.readyAt ?? null,
        submission: document.submission,
        version: document.version
    });
}

class MongoOrderRepository extends OrderRepository {
    async insert(order, transaction = null) {
        await OrderModel.init();

        try {
            await withDuplicateKeyAsConflict(
                () => OrderModel.create([{ _id: order.id, ...order.toState(), version: order.version }], {
                    session: transaction
                }),
                'Esta submissão já foi aceite.'
            );
        } catch (error) {
            if (error instanceof ConflictError) {
                throw new ConflictError(error.message, 'DUPLICATE_SUBMISSION');
            }

            throw error;
        }

        return order;
    }

    async save(order, transaction = null) {
        const { status, readyAt } = order.toState();

        await saveVersioned(OrderModel, order, { status, readyAt }, transaction);

        return order;
    }

    async findById(id, transaction = null) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await OrderModel.findById(id).session(transaction).lean());
    }

    async findByOrderNumber(orderNumber, transaction = null) {
        if (typeof orderNumber !== 'string') {
            return null;
        }

        return toDomain(await OrderModel.findOne({ orderNumber }).session(transaction).lean());
    }

    async findBySubmission(scope, key, transaction = null) {
        return toDomain(
            await OrderModel
                .findOne({ 'submission.scope': scope, 'submission.key': key })
                .session(transaction)
                .lean()
        );
    }

    async search({ customerNumber = null, statuses = null, markerCode = null, from = null, to = null, limit = null } = {}) {
        const query = {};

        if (customerNumber) {
            query['client.customerNumber'] = customerNumber;
        }

        if (Array.isArray(statuses) && statuses.length > 0) {
            query.status = { $in: statuses };
        }

        if (markerCode) {
            query['fulfilment.markerCode'] = markerCode;
        }

        if (from || to) {
            query.confirmedAt = {};

            if (from) {
                query.confirmedAt.$gte = from;
            }

            if (to) {
                query.confirmedAt.$lte = to;
            }
        }

        let cursor = OrderModel.find(query).sort({ confirmedAt: -1, _id: -1 });

        if (Number.isSafeInteger(limit) && limit > 0) {
            cursor = cursor.limit(limit);
        }

        return (await cursor.lean()).map(toDomain);
    }
}

module.exports = MongoOrderRepository;
