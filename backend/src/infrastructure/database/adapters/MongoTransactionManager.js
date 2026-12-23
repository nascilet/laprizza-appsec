const mongoose = require('mongoose');

const TransactionManager = require('../../../application/interfaces/TransactionManager');

// Requires a replica set (ADR-0020). The transaction is the Mongoose ClientSession.
class MongoTransactionManager extends TransactionManager {
    async runInTransaction(work) {
        const session = await mongoose.startSession();

        try {
            let result;

            await session.withTransaction(async () => {
                result = await work(session);
            });

            return result;
        } finally {
            await session.endSession();
        }
    }
}

module.exports = MongoTransactionManager;
