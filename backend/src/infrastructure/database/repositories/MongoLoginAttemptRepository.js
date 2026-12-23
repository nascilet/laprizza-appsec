'use strict';

const LoginAttemptRepository =
    require('../../../application/user/LoginAttemptRepository');

const LoginAttemptModel = require('../models/LoginAttemptModel');

class MongoLoginAttemptRepository extends LoginAttemptRepository {
    toAttemptData(attempt) {
        if (!attempt) {
            return null;
        }

        return {
            identifier: attempt.identifier,
            failedCount: attempt.failedCount,
            lastFailedAt: attempt.lastFailedAt ?? null,
            lockedUntil: attempt.lockedUntil ?? null,
            expiresAt: attempt.expiresAt
        };
    }

    async findByIdentifier(identifier, now = new Date()) {
        const attempt = await LoginAttemptModel.findOne({
            identifier,
            expiresAt: { $gt: now }
        }).lean();

        return this.toAttemptData(attempt);
    }

    async registerFailure(identifier, now, windowMs) {
        await LoginAttemptModel.deleteOne({
            identifier,
            expiresAt: { $lte: now }
        });

        const attempt = await LoginAttemptModel.findOneAndUpdate(
            { identifier },
            {
                $inc: { failedCount: 1 },
                $set: {
                    lastFailedAt: now,
                    expiresAt: new Date(now.getTime() + windowMs)
                }
            },
            {
                upsert: true,
                returnDocument: 'after',
                setDefaultsOnInsert: true
            }
        ).lean();

        return this.toAttemptData(attempt);
    }

    async lock(identifier, lockedUntil) {
        await LoginAttemptModel.updateOne(
            { identifier },
            {
                $set: {
                    failedCount: 0,
                    lockedUntil,
                    expiresAt: lockedUntil
                }
            }
        );
    }

    async reset(identifier) {
        await LoginAttemptModel.deleteOne({ identifier });
    }
}

module.exports = MongoLoginAttemptRepository;