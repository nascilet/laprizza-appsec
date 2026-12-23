// The transaction passed to `work` is opaque to the Application layer:
// it is only forwarded to repository methods.
class TransactionManager {
    async runInTransaction(work) {
        throw new Error('Not implemented.');
    }
}

module.exports = TransactionManager;
