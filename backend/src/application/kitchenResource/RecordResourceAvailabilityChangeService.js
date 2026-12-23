'use strict';

const NotFoundError = require('../errors/NotFoundError');
const ResourceAvailabilityChange = require('../../domain/kitchenResource/ResourceAvailabilityChange');

// Changes always refer to the resources of the active kitchen configuration.
class RecordResourceAvailabilityChangeService {
    constructor({ kitchenConfigurationRepository, resourceAvailabilityChangeRepository, idGenerator }) {
        this.kitchenConfigurationRepository = kitchenConfigurationRepository;
        this.resourceAvailabilityChangeRepository = resourceAvailabilityChangeRepository;
        this.idGenerator = idGenerator;
    }

    async execute({ resourceId, from, to = null, unavailableSlots = null, reason }, { userId }) {
        const kitchen = await this.kitchenConfigurationRepository.findActive();

        if (!kitchen) {
            throw new NotFoundError('Não existe nenhuma configuração de cozinha ativa.');
        }

        const change = ResourceAvailabilityChange.record({
            id: this.idGenerator.nextId(),
            kitchenConfigurationCode: kitchen.code,
            resource: kitchen.findResource(resourceId),
            from,
            to,
            unavailableSlots,
            reason,
            createdBy: userId,
            now: new Date()
        });

        return this.resourceAvailabilityChangeRepository.create(change);
    }
}

module.exports = RecordResourceAvailabilityChangeService;
