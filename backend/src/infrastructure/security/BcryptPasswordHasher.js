const bcrypt = require('bcryptjs');

const PasswordHasher = require('../../application/interfaces/PasswordHasher');

const SALT_ROUNDS = 12;

// Hash of a random password with the same cost, compared when there is no
// stored hash so that the response time is the same (AA01).
const DUMMY_PASSWORD_HASH =
    '$2b$12$qqsjGEbvyjSR0anARB/jne5enR1eNsZUQXW1NJPrtu/FEfnS1en2S';

class BcryptPasswordHasher extends PasswordHasher {
    async hash(plainPassword) {
        return bcrypt.hash(plainPassword, SALT_ROUNDS);
    }

    async verify(plainPassword, passwordHash) {
        const matches = await bcrypt.compare(
            plainPassword,
            passwordHash || DUMMY_PASSWORD_HASH
        );

        return Boolean(passwordHash) && matches;
    }
}

module.exports = BcryptPasswordHasher;
