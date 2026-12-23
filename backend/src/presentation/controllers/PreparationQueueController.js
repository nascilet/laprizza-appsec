'use strict';

class PreparationQueueController {
    constructor({ getPreparationQueueService }) {
        this.getPreparationQueueService = getPreparationQueueService;

        this.list = this.list.bind(this);
    }

    async list(req, res, next) {
        try {
            const { status, afterSequence, limit, groups } = req.query;
            const { items, lastSequence } = await this.getPreparationQueueService.execute({
                openGroups: groups === 'open',
                ...(status ? { statuses: status.split(',') } : {}),
                afterSequence: afterSequence === undefined ? null : Number(afterSequence),
                ...(limit ? { limit: Number(limit) } : {})
            });

            return res.status(200).json({ items: items.map(item => item.toJSON()), lastSequence });
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = PreparationQueueController;
