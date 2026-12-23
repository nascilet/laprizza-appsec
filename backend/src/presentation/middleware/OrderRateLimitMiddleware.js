'use strict';

const TooManyRequestsError = require('../../application/errors/TooManyRequestsError');

const WINDOW_MS = 60 * 1000;
const MAX_ENTRIES = 10000;

const LIMITS = Object.freeze({
    submission: 20,
    quote: 60
});

// Ordering is public and submission reserves finite delivery markers, so
// requests are limited per client IP (see TRUST_PROXY), with one budget for
// submissions and another for quotes. In memory: per back-end instance.
class OrderRateLimitMiddleware {
    constructor() {
        this.buckets = new Map(Object.keys(LIMITS).map(name => [name, new Map()]));

        this.submission = this.limiter('submission');
        this.quote = this.limiter('quote');
    }

    limiter(name) {
        const requests = this.buckets.get(name);
        const max = LIMITS[name];

        return (req, res, next) => {
            const now = Date.now();
            const key = req.ip ?? 'unknown';
            const recent = (requests.get(key) ?? []).filter(time => now - time < WINDOW_MS);

            if (recent.length >= max) {
                requests.set(key, recent);
                const retryAfterSeconds = Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);

                return next(new TooManyRequestsError(
                    'Demasiados pedidos de encomendas. Tente novamente dentro de instantes.',
                    retryAfterSeconds
                ));
            }

            recent.push(now);
            requests.set(key, recent);

            if (requests.size > MAX_ENTRIES) {
                OrderRateLimitMiddleware.prune(requests, now);
            }

            return next();
        };
    }

    static prune(requests, now) {
        for (const [key, times] of requests) {
            if (times.every(time => now - time >= WINDOW_MS)) {
                requests.delete(key);
            }
        }
    }
}

OrderRateLimitMiddleware.LIMITS = LIMITS;

module.exports = OrderRateLimitMiddleware;
