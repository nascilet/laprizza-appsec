'use strict';

const crypto = require('node:crypto');

// Guest order access token (AA08). Only its SHA-256 hash is stored.

const TOKEN_BYTES = 32;

function hashOrderAccessToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function generateOrderAccessToken() {
    const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');

    return { token, hash: hashOrderAccessToken(token) };
}

function matchesOrderAccessToken(token, expectedHash) {
    if (typeof token !== 'string' || !token || typeof expectedHash !== 'string') {
        return false;
    }

    const actual = Buffer.from(hashOrderAccessToken(token), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');

    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = {
    generateOrderAccessToken,
    hashOrderAccessToken,
    matchesOrderAccessToken
};
