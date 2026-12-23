const SequenceGenerator = require('../../../application/interfaces/SequenceGenerator');
const CounterModel = require('../models/CounterModel');

class MongoSequenceGenerator extends SequenceGenerator {
    async reserveRange(name, count, transaction = null) {
        if (!Number.isSafeInteger(count) || count < 1) {
            throw new Error('The number of values to reserve must be a positive integer.');
        }

        const counter = await CounterModel.findOneAndUpdate(
            { _id: `sequence:${name}` },
            { $inc: { value: count } },
            { upsert: true, returnDocument: 'after', session: transaction }
        ).lean();

        return counter.value - count + 1;
    }
}

module.exports = MongoSequenceGenerator;
