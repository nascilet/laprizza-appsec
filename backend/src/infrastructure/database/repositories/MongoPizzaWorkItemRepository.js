const PizzaWorkItemRepository = require('../../../application/interfaces/PizzaWorkItemRepository');
const PizzaWorkItem = require('../../../domain/order/PizzaWorkItem');
const PizzaWorkItemModel = require('../models/PizzaWorkItemModel');
const { withDuplicateKeyAsConflict } = require('../duplicateKey');
const saveVersioned = require('../versionedSave');

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new PizzaWorkItem({
        id: document._id,
        orderId: document.orderId,
        orderNumber: document.orderNumber,
        lineNo: document.lineNo,
        unitIndex: document.unitIndex,
        serviceGroupId: document.serviceGroupId,
        markerCode: document.markerCode ?? null,
        pizza: document.pizza,
        confirmedAt: document.confirmedAt,
        acceptanceSequence: document.acceptanceSequence,
        status: document.status,
        startedAt: document.startedAt ?? null,
        completedAt: document.completedAt ?? null,
        version: document.version
    });
}

function toDocument(workItem) {
    const { id, ...state } = workItem.toJSON();

    return { _id: id, ...state, version: workItem.version };
}

class MongoPizzaWorkItemRepository extends PizzaWorkItemRepository {
    async insertMany(workItems, transaction = null) {
        if (workItems.length === 0) {
            return workItems;
        }

        await PizzaWorkItemModel.init();

        await withDuplicateKeyAsConflict(
            () => PizzaWorkItemModel.insertMany(workItems.map(toDocument), { session: transaction }),
            'Esta pizza já está na fila de preparação.'
        );

        return workItems;
    }

    async save(workItem, transaction = null) {
        await saveVersioned(
            PizzaWorkItemModel,
            workItem,
            {
                status: workItem.status,
                startedAt: workItem.startedAt,
                completedAt: workItem.completedAt
            },
            transaction
        );

        return workItem;
    }

    async findById(id, transaction = null) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await PizzaWorkItemModel.findById(id).session(transaction).lean());
    }

    async findByOrderId(orderId, transaction = null) {
        const documents = await PizzaWorkItemModel
            .find({ orderId })
            .sort({ lineNo: 1, unitIndex: 1 })
            .session(transaction)
            .lean();

        return documents.map(toDomain);
    }

    async search({ statuses = null, afterSequence = null, limit = null } = {}) {
        const query = {};

        if (Array.isArray(statuses) && statuses.length > 0) {
            query.status = { $in: statuses };
        }

        if (Number.isSafeInteger(afterSequence)) {
            query.acceptanceSequence = { $gt: afterSequence };
        }

        let cursor = PizzaWorkItemModel.find(query).sort({ acceptanceSequence: 1 });

        if (Number.isSafeInteger(limit) && limit > 0) {
            cursor = cursor.limit(limit);
        }

        return (await cursor.lean()).map(toDomain);
    }

    async findByIds(ids, transaction = null) {
        const valid = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];

        if (valid.length === 0) {
            return [];
        }

        const documents = await PizzaWorkItemModel
            .find({ _id: { $in: valid } })
            .session(transaction)
            .lean();

        return documents.map(toDomain);
    }

    async searchOpenGroups() {
        const openOrderIds = await PizzaWorkItemModel.distinct('orderId', {
            status: { $in: ['PENDING', 'IN_PROGRESS'] }
        });

        const documents = await PizzaWorkItemModel
            .find({ orderId: { $in: openOrderIds } })
            .sort({ acceptanceSequence: 1 })
            .lean();

        return documents.map(toDomain);
    }
}

module.exports = MongoPizzaWorkItemRepository;
