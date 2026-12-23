'use strict';

const crypto = require('node:crypto');

// SEC-03 (OWASP Top 10:2025 A04 Cryptographic Failures): JWT_SECRET is the master secret of
// the session. It signs the session JWT directly; every other use gets its own
// key derived with HKDF-SHA256 (RFC 5869), so a key recovered or misused in one
// context (e.g. a CSRF HMAC) is never the key of another (the AES-GCM cookies).
const MIN_PRODUCTION_SECRET_BYTES = 32;
const PLACEHOLDER = /^replace-with/i;
const HKDF_SALT = 'laprizza/key-derivation/v1';

const PURPOSES = Object.freeze({
    CSRF_TOKEN: 'laprizza/csrf-token/v1',
    OIDC_FLOW_COOKIE: 'laprizza/oidc-flow-cookie/v1'
});

// Returns the master secret, refusing a missing one and, in production, a short
// one or the placeholder value of the .env.example files.
function masterSecret(env = process.env) {
    const secret = env.JWT_SECRET;

    if (!secret) {
        throw new Error('JWT_SECRET não está configurado.');
    }

    if (env.NODE_ENV === 'production') {
        if (Buffer.byteLength(secret, 'utf8') < MIN_PRODUCTION_SECRET_BYTES) {
            throw new Error(
                `JWT_SECRET deve ter pelo menos ${MIN_PRODUCTION_SECRET_BYTES} bytes em produção.`
            );
        }

        if (PLACEHOLDER.test(secret)) {
            throw new Error('JWT_SECRET ainda tem o valor de exemplo.');
        }
    }

    return secret;
}

function deriveKey(purpose, length = 32, env = process.env) {
    if (!Object.values(PURPOSES).includes(purpose)) {
        throw new Error(`Finalidade de chave desconhecida: ${purpose}`);
    }

    return Buffer.from(
        crypto.hkdfSync('sha256', masterSecret(env), HKDF_SALT, purpose, length)
    );
}

module.exports = {
    PURPOSES,
    MIN_PRODUCTION_SECRET_BYTES,
    masterSecret,
    deriveKey
};
