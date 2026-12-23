// The next customer number (e.g. "CUS-000001"): the identity of a Customer
// (ADR-0024). Numbers are never reused. Inside a transaction, an aborted
// attempt gives its number back.
class CustomerNumberGenerator {
    async nextCustomerNumber(transaction = null) {
        throw new Error('Not implemented.');
    }
}

module.exports = CustomerNumberGenerator;
