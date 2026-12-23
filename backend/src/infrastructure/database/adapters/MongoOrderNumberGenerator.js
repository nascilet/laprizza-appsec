const OrderNumberGenerator = require('../../../application/interfaces/OrderNumberGenerator');
const { orderNumber } = require('../../../domain/shared/identity');
const CounterModel = require('../models/CounterModel');

const SEQUENCE = 'orderNumber';

class MongoOrderNumberGenerator extends OrderNumberGenerator {
    async nextOrderNumber(transaction = null) {
        const counter = await CounterModel.findOneAndUpdate(
            { _id: SEQUENCE },
            { $inc: { value: 1 } },
            { upsert: true, returnDocument: 'after', session: transaction }
        ).lean();

        return orderNumber(counter.value);
    }
}

module.exports = MongoOrderNumberGenerator;
