const ConflictError = require('../../application/errors/ConflictError');

const DUPLICATE_KEY_CODE = 11000;

function isDuplicateKeyError(error) {
    return error?.code === DUPLICATE_KEY_CODE;
}

// Keeps MongoDB error codes inside Infrastructure.
async function withDuplicateKeyAsConflict(operation, message) {
    try {
        return await operation();
    } catch (error) {
        if (isDuplicateKeyError(error)) {
            throw new ConflictError(message);
        }

        throw error;
    }
}

module.exports = {
    isDuplicateKeyError,
    withDuplicateKeyAsConflict
};
