// The next order number, e.g. "ORD-000123".
class OrderNumberGenerator {
    async nextOrderNumber(transaction = null) {
        throw new Error('Not implemented.');
    }
}

module.exports = OrderNumberGenerator;
