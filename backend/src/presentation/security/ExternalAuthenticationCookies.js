'use strict';

const crypto = require('node:crypto');

const FLOW_COOKIE = 'laprizza_google_flow';
const PENDING_COOKIE = 'laprizza_google_registration';
const FLOW_DURATION_MS = 10 * 60 * 1000;

function flowKey() {
    const secret = process.env.JWT_SECRET;

    if (!secret) {
        throw new Error('JWT_SECRET não configurado.');
    }

    return crypto
        .createHash('sha256')
        .update(`laprizza-oidc-flow:${secret}`)
        .digest();
}

function seal(data) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', flowKey(), iv);

    const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(data), 'utf8'),
        cipher.final()
    ]);

    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function unseal(value) {
    const bytes = Buffer.from(value, 'base64url');

    if (bytes.length < 29) {
        throw new Error('Fluxo OAuth inválido.');
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', flowKey(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));

    return JSON.parse(
        Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
    );
}

function readCookie(req, name) {
    for (const part of (req.headers.cookie || '').split(';')) {
        const separator = part.indexOf('=');

        if (separator >= 0 && part.slice(0, separator).trim() === name) {
            return part.slice(separator + 1).trim();
        }
    }

    return null;
}

function isRecent(createdAt) {
    return Number.isFinite(createdAt) &&
        createdAt <= Date.now() &&
        Date.now() - createdAt <= FLOW_DURATION_MS;
}

function nonEmpty(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

function cookieOptions(path) {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path
    };
}

const FLOW_OPTIONS = () => cookieOptions('/api/auth/google');
const PENDING_OPTIONS = () => cookieOptions('/');

// AA02: encrypted, short-lived HttpOnly cookies keep the OAuth flow between the
// redirect and the callback, and the verified identity during registration.
class ExternalAuthenticationCookies {
    // flow: { state, nonce, codeVerifier, mode, userId?, invitationTokenHash? }
    saveFlow(res, flow) {
        res.cookie(
            FLOW_COOKIE,
            seal({ ...flow, createdAt: Date.now() }),
            { ...FLOW_OPTIONS(), maxAge: FLOW_DURATION_MS }
        );
    }

    // The flow cookie is single use: it is cleared when it is read.
    consumeFlow(req, res) {
        const value = readCookie(req, FLOW_COOKIE);

        res.clearCookie(FLOW_COOKIE, FLOW_OPTIONS());

        if (!value) {
            throw new Error('Estado OAuth não encontrado.');
        }

        const flow = unseal(value);

        if (
            !flow ||
            !nonEmpty(flow.state) ||
            !nonEmpty(flow.nonce) ||
            !nonEmpty(flow.codeVerifier) ||
            !isRecent(flow.createdAt)
        ) {
            throw new Error('Fluxo OAuth inválido ou expirado.');
        }

        return flow;
    }

    savePendingRegistration(res, identity) {
        res.cookie(
            PENDING_COOKIE,
            seal({ purpose: 'google-registration', identity, createdAt: Date.now() }),
            { ...PENDING_OPTIONS(), maxAge: FLOW_DURATION_MS }
        );
    }

    readPendingRegistration(req) {
        const value = readCookie(req, PENDING_COOKIE);

        if (!value) {
            return null;
        }

        try {
            const pending = unseal(value);

            if (
                pending?.purpose !== 'google-registration' ||
                !isRecent(pending.createdAt) ||
                !nonEmpty(pending.identity?.email) ||
                !nonEmpty(pending.identity?.issuer) ||
                !nonEmpty(pending.identity?.subject)
            ) {
                return null;
            }

            return pending.identity;
        } catch {
            return null;
        }
    }

    clearPendingRegistration(res) {
        res.clearCookie(PENDING_COOKIE, PENDING_OPTIONS());
    }
}

module.exports = ExternalAuthenticationCookies;
