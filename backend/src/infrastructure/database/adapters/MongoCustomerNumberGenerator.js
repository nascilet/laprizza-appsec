const CustomerNumberGenerator = require('../../../application/interfaces/CustomerNumberGenerator');
const { customerNumber } = require('../../../domain/shared/identity');
const CounterModel = require('../models/CounterModel');

const SEQUENCE = 'customerNumber';

// Atomic increment: two registrations at the same time never get the same number.
class MongoCustomerNumberGenerator extends CustomerNumberGenerator {
    async nextCustomerNumber(transaction = null) {
        const counter = await CounterModel.findOneAndUpdate(
            { _id: SEQUENCE },
            { $inc: { value: 1 } },
            { upsert: true, returnDocument: 'after', session: transaction }
        ).lean();

        return customerNumber(counter.value);
    }
}

module.exports = MongoCustomerNumberGenerator;
