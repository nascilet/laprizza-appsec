const MAX_LIMIT = 500;

// AA09 (ADR-0037): the audit trail, for the Administrator. Records hold no
// credentials, tokens, bodies or emails, so they are returned as stored.
class GetSecurityEventsService {
    constructor({ securityEventRepository }) {
        this.securityEventRepository = securityEventRepository;
    }

    async execute({ limit = 100, ...filter } = {}) {
        return this.securityEventRepository.find({
            ...filter,
            limit: Math.min(Math.max(Number(limit) || 100, 1), MAX_LIMIT)
        });
    }
}

module.exports = GetSecurityEventsService;
