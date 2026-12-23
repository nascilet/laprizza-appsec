// WEB07. Returns null when the forecast does not exist.
class ConsumptionForecastRepository {
    async create(forecast) {
        throw new Error('Not implemented.');
    }

    async findById(id) {
        throw new Error('Not implemented.');
    }

    async search() {
        throw new Error('Not implemented.');
    }

    // Saves the new version only if the stored one is still `previousVersion`;
    // returns null otherwise (concurrent update or deleted forecast).
    async update(forecast, previousVersion) {
        throw new Error('Not implemented.');
    }

    // Returns true when a forecast was deleted.
    async deleteById(id) {
        throw new Error('Not implemented.');
    }
}

module.exports = ConsumptionForecastRepository;
