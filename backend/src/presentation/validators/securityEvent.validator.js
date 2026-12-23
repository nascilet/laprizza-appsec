const Joi = require('joi');

// AA09: filters of the audit trail.
const securityEventsQuery = Joi.object({
    type: Joi.string().valid(
        'authentication_required', 'access_denied', 'csrf_rejected',
        'authentication', 'change', 'service_access'
    ),
    action: Joi.string().pattern(/^[A-Z][A-Z0-9_]{1,63}$/),
    outcome: Joi.string().valid('SUCCESS', 'FAILURE', 'DENIED'),
    userId: Joi.string().max(100),
    targetType: Joi.string().pattern(/^[a-z_]{1,40}$/),
    targetId: Joi.string().max(100),
    correlationId: Joi.string().pattern(/^[A-Za-z0-9._:-]{8,64}$/),
    from: Joi.date().iso(),
    to: Joi.date().iso().min(Joi.ref('from')),
    limit: Joi.number().integer().min(1).max(500).default(100)
});

module.exports = { securityEventsQuery };
