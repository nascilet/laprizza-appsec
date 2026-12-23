'use strict';

// AA09 (ADR-0037): read access to the audit trail.
class SecurityEventController {
    constructor({ getSecurityEventsService }) {
        this.getSecurityEventsService = getSecurityEventsService;
        this.list = this.list.bind(this);
    }

    async list(req, res, next) {
        try {
            const { from, to, ...filter } = req.query;
            const events = await this.getSecurityEventsService.execute({
                ...filter,
                from: from ? new Date(from) : null,
                to: to ? new Date(to) : null
            });

            return res.status(200).json(events);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = SecurityEventController;
