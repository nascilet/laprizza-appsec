'use strict';

const BcryptPasswordHasher = require('../../src/infrastructure/security/BcryptPasswordHasher');
const UuidIdGenerator = require('../../src/infrastructure/identity/UuidIdGenerator');
const MongoTransactionManager = require('../../src/infrastructure/database/adapters/MongoTransactionManager');
const EnvironmentApplicationSettings = require('../../src/infrastructure/config/EnvironmentApplicationSettings');

// No database transaction, for unit tests and standalone MongoDB.
class FakeTransactionManager {
    constructor() {
        this.transactions = 0;
    }

    async runInTransaction(work) {
        this.transactions += 1;
        return work(null);
    }
}

module.exports = {
    FakeTransactionManager,
    BcryptPasswordHasher,
    UuidIdGenerator,
    MongoTransactionManager,
    EnvironmentApplicationSettings
};
