// AI01. Returns null when the calculation does not exist.
class BomCalculationRepository {
    async create(calculation) {
        throw new Error('Not implemented.');
    }

    // Stores the status, result and error of an existing calculation.
    async save(calculation) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    // Summaries, most recent first.
    async search() {
        throw new Error('Not implemented.');
    }

    // Records the confirmed consumption only if none was recorded yet
    // (atomic). Returns false when another confirmation got there first.
    async claimConsumption(calculation) {
        throw new Error('Not implemented.');
    }

    // Undoes claimConsumption when the stock could not be withdrawn.
    async releaseConsumption(id) {
        throw new Error('Not implemented.');
    }

    // Another calculation whose consumption was confirmed for one of these
    // order identifiers, or null.
    async findConfirmedByOrderIds(orderIds, excludeId) {
        throw new Error('Not implemented.');
    }
}

module.exports = BomCalculationRepository;
