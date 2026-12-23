'use strict';

const ValidationError = require('../../application/errors/ValidationError');

// SEC-12 (OWASP Top 10:2025 A10): a NUL character has no meaning in any LaPrizza
// field, and MongoDB refuses it inside a regular expression, which turned a search
// such as ?name=a%00b into a 500 with a stack trace in the log. Requests carrying
// one, in the query, the route parameters or anywhere in a JSON body, are refused
// with 400 before they reach a controller.
const NUL = '\u0000';

function containsNul(value, depth = 0) {
    if (typeof value === 'string') return value.includes(NUL);
    if (depth > 32 || value === null || typeof value !== 'object') return false;

    return Object.entries(value).some(
        ([key, item]) => key.includes(NUL) || containsNul(item, depth + 1)
    );
}

function rejectNullBytes(req, res, next) {
    if (containsNul(req.query) || containsNul(req.body) || containsNul(req.path)) {
        return next(new ValidationError('O pedido contém caracteres inválidos.'));
    }

    return next();
}

module.exports = rejectNullBytes;
module.exports.containsNul = containsNul;
