'use strict';

const NotFoundError = require('../errors/NotFoundError');

class RevokeResourceAvailabilityChangeService {
    constructor({ resourceAvailabilityChangeRepository }) {
        this.resourceAvailabilityChangeRepository = resourceAvailabilityChangeRepository;
    }

    async execute(changeId, { reason }, { userId }) {
        const change = await this.resourceAvailabilityChangeRepository.findById(changeId);

        if (!change) {
            throw new NotFoundError('Alteração de disponibilidade não encontrada.');
        }

        change.revoke({ now: new Date(), revokedBy: userId, reason });

        return this.resourceAvailabilityChangeRepository.save(change);
    }
}

module.exports = RevokeResourceAvailabilityChangeService;
