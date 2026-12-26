'use strict';

// A non-null object that is not an array, such as a request body or a set of changes.
function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

module.exports = { isPlainObject };
