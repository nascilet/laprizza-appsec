'use strict';

class SharedResourceFileRepository {

    async save(file, category) {
        throw new Error('Not implemented.');
    }

    async findByStoredName(storedName, category) {
        throw new Error('Not implemented.');
    }

    async delete(storedName, category) {
        throw new Error('Not implemented.');
    }
}

module.exports = SharedResourceFileRepository;
