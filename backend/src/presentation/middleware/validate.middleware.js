
'use strict';

// SEC-13: Joi's pattern messages repeat the rejected value ("with value <script>..."),
// so an API error would reflect the attacker's input back. The field and the rule
// are enough for the client; the value is never echoed.
const MESSAGES_WITHOUT_VALUES = Object.freeze({
    'string.pattern.base': '{{#label}} has an invalid format',
    'string.pattern.name': '{{#label}} has an invalid format',
    'string.pattern.invert.base': '{{#label}} has an invalid format',
    'string.pattern.invert.name': '{{#label}} has an invalid format'
});

function validate(schemas) {
    const allowedSegments = ['body', 'params', 'query'];

    for (const [segment, schema] of Object.entries(schemas)) {
        if (!allowedSegments.includes(segment)) {
            throw new Error(
                `Unsupported validation segment: ${segment}`
            );
        }

        if (!schema || typeof schema.validate !== 'function') {
            throw new TypeError(
                `Invalid Joi schema for request segment: ${segment}`
            );
        }
    }

    return (req, res, next) => {
        const details = [];

        for (const [segment, schema] of Object.entries(schemas)) {
            const { error, value } = schema.validate(
                req[segment] ?? {},
                {
                    abortEarly: false,
                    messages: MESSAGES_WITHOUT_VALUES
                }
            );

            if (error) {
                details.push(
                    ...error.details.map(detail => detail.message)
                );
                continue;
            }

            if (segment !== 'query') {
                req[segment] = value;
            }
        }

        if (details.length > 0) {
            return res.status(400).json({
                message: 'Invalid request data.',
                details
            });
        }

        next();
    };
}

module.exports = validate;
