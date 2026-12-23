class PasswordHasher {
    async hash(plainPassword) {
        throw new Error('Not implemented.');
    }

    // With no passwordHash it still spends the time of a real comparison and returns
    // false, so the response time does not reveal whether an account exists (AA01).
    async verify(plainPassword, passwordHash) {
        throw new Error('Not implemented.');
    }
}

module.exports = PasswordHasher;
