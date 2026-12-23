const ConsumptionForecastRepository = require(
    '../../../application/interfaces/ConsumptionForecastRepository'
);
const ConsumptionForecast = require(
    '../../../domain/consumptionForecast/ConsumptionForecast'
);
const ConsumptionForecastModel = require('../models/ConsumptionForecastModel');

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new ConsumptionForecast({
        id: document._id,
        name: document.name,
        startDate: document.startDate,
        endDate: document.endDate,
        version: document.version,
        entries: (document.entries ?? []).map(entry => ({
            date: entry.date,
            productId: entry.productId,
            pizzaSizeCode: entry.pizzaSizeCode ?? null,
            quantity: entry.quantity
        })),
        createdAt: document.createdAt ?? null,
        updatedAt: document.updatedAt ?? null
    });
}

function toPersistence(forecast) {
    return {
        name: forecast.name,
        startDate: forecast.startDate,
        endDate: forecast.endDate,
        version: forecast.version,
        entries: forecast.entries.map(entry => ({ ...entry }))
    };
}

class MongoConsumptionForecastRepository extends ConsumptionForecastRepository {
    async create(forecast) {
        const document = await ConsumptionForecastModel.create({
            _id: forecast.id,
            ...toPersistence(forecast)
        });

        return toDomain(document.toObject());
    }

    async findById(id) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await ConsumptionForecastModel.findById(id).lean());
    }

    async search() {
        const documents = await ConsumptionForecastModel
            .find()
            .sort({ updatedAt: -1, _id: 1 })
            .lean();

        return documents.map(toDomain);
    }

    async update(forecast, previousVersion) {
        const document = await ConsumptionForecastModel.findOneAndUpdate(
            { _id: forecast.id, version: previousVersion },
            { $set: toPersistence(forecast) },
            { returnDocument: 'after', runValidators: true }
        ).lean();

        return toDomain(document);
    }

    async deleteById(id) {
        if (typeof id !== 'string') {
            return false;
        }

        const result = await ConsumptionForecastModel.deleteOne({ _id: id });

        return result.deletedCount > 0;
    }
}

module.exports = MongoConsumptionForecastRepository;
