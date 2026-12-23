'use strict';

const NotFoundError = require('../errors/NotFoundError');
const DeliveryMarker = require('../../domain/order/DeliveryMarker');

// Lets a Manager free a marker blocked by an order that will not complete.
class ReleaseDeliveryMarkerService {
    constructor({ deliveryMarkerAssignmentRepository, transactionManager }) {
        this.deliveryMarkerAssignmentRepository = deliveryMarkerAssignmentRepository;
        this.transactionManager = transactionManager;
    }

    async execute({ markerCode, reason }, { userId }) {
        const code = new DeliveryMarker(markerCode).code;

        return this.transactionManager.runInTransaction(async transaction => {
            const assignment = await this.deliveryMarkerAssignmentRepository.findActiveByMarkerCode(code, transaction);

            if (!assignment) {
                throw new NotFoundError(`O marcador ${code} não está atribuído a nenhuma encomenda.`);
            }

            assignment.release({ now: new Date(), releasedBy: userId, reason });
            await this.deliveryMarkerAssignmentRepository.save(assignment, transaction);

            return assignment;
        });
    }
}

module.exports = ReleaseDeliveryMarkerService;
