class SecurityEventRepository {
    async record(event) {
        throw new Error('Not implemented.');
    }

    // AA09: newest first, filtered by the fields given.
    async find(filter) {
        throw new Error('Not implemented.');
    }
}

module.exports = SecurityEventRepository;
