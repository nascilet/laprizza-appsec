'use strict';

const crypto = require('node:crypto');

const { PURPOSES, deriveKey } = require('./crypto/secretKeys');

const FLOW_COOKIE = 'laprizza_google_flow';
const PENDING_COOKIE = 'laprizza_google_registration';
const FLOW_DURATION_MS = 10 * 60 * 1000;

// SEC-04: AES-256-GCM with a 96-bit IV and a full 128-bit tag. The tag length is
// fixed on both sides so a truncated tag can never be accepted.
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

// SEC-03: a key of its own, derived from JWT_SECRET with HKDF.
function flowKey() {
    return deriveKey(PURPOSES.OIDC_FLOW_COOKIE);
}

function seal(data) {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-gcm', flowKey(), iv, {
        authTagLength: AUTH_TAG_LENGTH
    });

    const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(data), 'utf8'),
        cipher.final()
    ]);

    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function unseal(value) {
    const bytes = Buffer.from(value, 'base64url');

    const headerLength = IV_LENGTH + AUTH_TAG_LENGTH;

    if (bytes.length <= headerLength) {
        throw new Error('Fluxo OAuth inválido.');
    }

    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        flowKey(),
        bytes.subarray(0, IV_LENGTH),
        { authTagLength: AUTH_TAG_LENGTH }
    );
    decipher.setAuthTag(bytes.subarray(IV_LENGTH, headerLength));

    return JSON.parse(
        Buffer.concat([decipher.update(bytes.subarray(headerLength)), decipher.final()]).toString('utf8')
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
