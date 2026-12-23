'use strict';

const crypto = require('node:crypto');

const { runWithContext } = require('../../application/correlation/requestContext');

const HEADER = 'X-Correlation-Id';
// A caller may pass its own identifier; anything else is replaced, so the
// header can never inject text into the records.
const VALID = /^[A-Za-z0-9._:-]{8,64}$/;

// AA09 (ADR-0037): every /api request carries one correlation identifier,
// returned to the caller and forwarded to the AI planning service.
function correlation(req, res, next) {
    const supplied = req.get(HEADER);
    const correlationId = typeof supplied === 'string' && VALID.test(supplied)
        ? supplied
        : crypto.randomUUID();

    req.correlationId = correlationId;
    res.set(HEADER, correlationId);

    return runWithContext({ correlationId }, next);
}

module.exports = correlation;
module.exports.HEADER = HEADER;
