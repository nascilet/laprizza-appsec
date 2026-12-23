'use strict';

const PasswordResetTokenRepository =
    require('../../../application/passwordReset/PasswordResetTokenRepository');

const PasswordResetToken =
    require('../../../domain/passwordReset/PasswordResetToken');

const PasswordResetTokenModel =
    require('../models/PasswordResetTokenModel');

class MongoPasswordResetTokenRepository extends PasswordResetTokenRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        return new PasswordResetToken({
            id: document._id.toString(),
            userId: document.userId,
            tokenHash: document.tokenHash,
            expiresAt: document.expiresAt,
            createdAt: document.createdAt,
            usedAt: document.usedAt ?? null
        });
    }

    async create(resetToken, session = null) {
        const [document] = await PasswordResetTokenModel.create(
            [
                {
                    _id: resetToken.id,
                    userId: resetToken.userId,
                    tokenHash: resetToken.tokenHash,
                    expiresAt: resetToken.expiresAt,
                    usedAt: resetToken.usedAt,
                    createdAt: resetToken.createdAt
                }
            ],
            session ? { session } : {}
        );

        return this.toDomain(document);
    }

    async findByTokenHash(tokenHash) {
        const document = await PasswordResetTokenModel
            .findOne({ tokenHash })
            .lean();

        return this.toDomain(document);
    }

    async findLatestByUserId(userId) {
        const document = await PasswordResetTokenModel
            .findOne({ userId })
            .sort({ createdAt: -1 })
            .lean();

        return this.toDomain(document);
    }

    async consumeIfUsable(tokenHash, now, session = null) {
        const document = await PasswordResetTokenModel.findOneAndUpdate(
            {
                tokenHash,
                usedAt: null,
                expiresAt: { $gt: now }
            },
            { $set: { usedAt: now } },
            {
                returnDocument: 'after',
                ...(session ? { session } : {})
            }
        ).lean();

        return this.toDomain(document);
    }

    async deleteUnusedByUserId(userId, session = null) {
        await PasswordResetTokenModel.deleteMany(
            { userId, usedAt: null },
            session ? { session } : {}
        );
    }
}

module.exports = MongoPasswordResetTokenRepository;