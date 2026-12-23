const DeliveryMarkerAssignmentRepository = require(
    '../../../application/interfaces/DeliveryMarkerAssignmentRepository'
);
const DeliveryMarkerAssignment = require('../../../domain/order/DeliveryMarkerAssignment');
const DeliveryMarkerAssignmentModel = require('../models/DeliveryMarkerAssignmentModel');
const ConflictError = require('../../../application/errors/ConflictError');
const { withDuplicateKeyAsConflict } = require('../duplicateKey');
const saveVersioned = require('../versionedSave');

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new DeliveryMarkerAssignment({
        id: document._id,
        markerCode: document.markerCode,
        orderId: document.orderId,
        orderNumber: document.orderNumber,
        status: document.status,
        assignedAt: document.assignedAt,
        releasedAt: document.releasedAt ?? null,
        releasedBy: document.releasedBy ?? null,
        releaseReason: document.releaseReason ?? null,
        version: document.version
    });
}

class MongoDeliveryMarkerAssignmentRepository extends DeliveryMarkerAssignmentRepository {
    async create(assignment, transaction = null) {
        await DeliveryMarkerAssignmentModel.init();

        const { id, ...state } = assignment.toJSON();

        try {
            await withDuplicateKeyAsConflict(
                () => DeliveryMarkerAssignmentModel.create(
                    [{ _id: id, ...state, version: assignment.version }],
                    { session: transaction }
                ),
                `O marcador ${assignment.markerCode} já está atribuído a outra encomenda por concluir.`
            );
        } catch (error) {
            if (error instanceof ConflictError) {
                throw new ConflictError(error.message, 'MARKER_IN_USE');
            }

            throw error;
        }

        return assignment;
    }

    async save(assignment, transaction = null) {
        await saveVersioned(
            DeliveryMarkerAssignmentModel,
            assignment,
            {
                status: assignment.status,
                releasedAt: assignment.releasedAt,
                releasedBy: assignment.releasedBy,
                releaseReason: assignment.releaseReason
            },
            transaction
        );

        return assignment;
    }

    async findActiveByMarkerCode(markerCode, transaction = null) {
        return toDomain(
            await DeliveryMarkerAssignmentModel
                .findOne({ markerCode, status: 'ACTIVE' })
                .session(transaction)
                .lean()
        );
    }

    async findActiveByOrderId(orderId, transaction = null) {
        return toDomain(
            await DeliveryMarkerAssignmentModel
                .findOne({ orderId, status: 'ACTIVE' })
                .session(transaction)
                .lean()
        );
    }

    async findByMarkerCode(markerCode) {
        const documents = await DeliveryMarkerAssignmentModel
            .find({ markerCode })
            .sort({ assignedAt: -1 })
            .lean();

        return documents.map(toDomain);
    }
}

module.exports = MongoDeliveryMarkerAssignmentRepository;
