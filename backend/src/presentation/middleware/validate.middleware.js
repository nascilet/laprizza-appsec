
'use strict';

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
                    abortEarly: false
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
