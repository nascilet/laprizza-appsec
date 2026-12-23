'use strict';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

function isLocked(attempt, now = new Date()) {
    return Boolean(
        attempt &&
        attempt.lockedUntil instanceof Date &&
        attempt.lockedUntil > now
    );
}

function shouldLock(failedCount) {
    return Number.isInteger(failedCount) &&
        failedCount >= MAX_FAILED_ATTEMPTS;
}

function lockUntil(now = new Date()) {
    return new Date(now.getTime() + LOCK_DURATION_MS);
}

function secondsUntilUnlock(attempt, now = new Date()) {
    if (!isLocked(attempt, now)) {
        return 0;
    }

    return Math.ceil(
        (attempt.lockedUntil.getTime() - now.getTime()) / 1000
    );
}

module.exports = {
    MAX_FAILED_ATTEMPTS,
    LOCK_DURATION_MS,
    FAILURE_WINDOW_MS,
    isLocked,
    shouldLock,
    lockUntil,
    secondsUntilUnlock
};
