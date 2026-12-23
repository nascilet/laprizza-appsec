'use strict';

const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const { PURPOSES, masterSecret, deriveKey } = require('./crypto/secretKeys');

const COOKIE_NAME = 'laprizza_session';
const SESSION_DURATION_SECONDS = 60 * 60;

// SEC-03: the master secret signs the session JWT; in production it must be
// long enough and not the example value.
function secret() {
    return masterSecret();
}

// SEC-03: the CSRF HMAC has its own derived key, not the JWT signing key.
function csrfKey() {
    return deriveKey(PURPOSES.CSRF_TOKEN);
}

function cookieOptions() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    };
}

function parseCookies(req) {
    const result = {};

    for (const part of (req.headers.cookie || '').split(';')) {
        const separator = part.indexOf('=');

        if (separator === -1) {
            continue;
        }

        try {
            result[part.slice(0, separator).trim()] =
                decodeURIComponent(part.slice(separator + 1).trim());
        } catch {
            // Ignore malformed cookies.
        }
    }

    return result;
}

// AA04/ADR-0016: the signed JWT stays in an HttpOnly cookie, never exposed to
// the SPA; state-changing requests also need a CSRF token bound to the session.
class SessionManager {
    static get COOKIE_NAME() {
        return COOKIE_NAME;
    }

    constructor({ sessionRevocationService }) {
        this.sessionRevocationService = sessionRevocationService;
    }

    readToken(req) {
        return parseCookies(req)[COOKIE_NAME] || null;
    }

    issue(res, user) {
        const token = jwt.sign(
            { sub: user.id, roles: user.roles },
            secret(),
            {
                expiresIn: SESSION_DURATION_SECONDS,
                jwtid: crypto.randomUUID(),
                algorithm: 'HS256'
            }
        );

        res.cookie(COOKIE_NAME, token, {
            ...cookieOptions(),
            maxAge: SESSION_DURATION_SECONDS * 1000
        });

        return token;
    }

    clear(res) {
        res.clearCookie(COOKIE_NAME, cookieOptions());
    }

    // Returns the session payload, or null when the session is missing,
    // invalid, expired, or revoked.
    async verify(req) {
        const token = this.readToken(req);

        if (!token) {
            return null;
        }

        let payload;

        try {
            payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
        } catch {
            return null;
        }

        if (
            !payload ||
            typeof payload.sub !== 'string' ||
            typeof payload.jti !== 'string' ||
            typeof payload.exp !== 'number'
        ) {
            return null;
        }

        if (await this.sessionRevocationService.isRevoked(payload.jti)) {
            return null;
        }

        return payload;
    }

    async revoke(payload) {
        if (!payload?.jti || !payload?.exp) {
            return;
        }

        await this.sessionRevocationService.revoke({
            sessionId: payload.jti,
            expiresAt: new Date(payload.exp * 1000)
        });
    }

    // CSRF token bound to the session id; readable by the SPA.
    createCsrfToken(payload) {
        const nonce = crypto.randomBytes(24).toString('hex');

        const signature = crypto
            .createHmac('sha256', csrfKey())
            .update(`${payload.jti}.${nonce}`)
            .digest('hex');

        return `${nonce}.${signature}`;
    }

    verifyCsrfToken(payload, token) {
        if (typeof token !== 'string' || !/^[a-f0-9]{48}\.[a-f0-9]{64}$/.test(token)) {
            return false;
        }

        const [nonce, signature] = token.split('.');

        const expected = crypto
            .createHmac('sha256', csrfKey())
            .update(`${payload.jti}.${nonce}`)
            .digest();

        const supplied = Buffer.from(signature, 'hex');

        return supplied.length === expected.length &&
            crypto.timingSafeEqual(supplied, expected);
    }
}

module.exports = SessionManager;
