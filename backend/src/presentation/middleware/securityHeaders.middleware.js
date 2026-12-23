'use strict';

// SEC-01 (OWASP Top 10:2025 A02 Security Misconfiguration): hardening headers of every API
// response. The API only answers JSON and images to the SPA of the same origin,
// so nothing it returns may run scripts, be framed or be sniffed into another
// content type. The SPA's own policy (CSP for HTML) is set by the entry proxy.
const API_HEADERS = Object.freeze({
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
});

const HSTS = 'max-age=31536000; includeSubDomains';

function securityHeaders(req, res, next) {
    res.set(API_HEADERS);

    // Only over HTTPS (req.secure honours TRUST_PROXY and X-Forwarded-Proto).
    if (req.secure) {
        res.set('Strict-Transport-Security', HSTS);
    }

    next();
}

module.exports = securityHeaders;
module.exports.API_HEADERS = API_HEADERS;
module.exports.HSTS = HSTS;
