'use strict';

const { isOpaqueId } = require('../../../domain/shared/identity');

const InvitationRepository = require(
    '../../../application/invitation/InvitationRepository'
);

const {
    Invitation,
    INVITATION_STATUS,
    INVITATION_CREATOR_TYPE
} = require('../../../domain/invitation/Invitation');

const InvitationModel = require(
    '../models/InvitationModel'
);

class MongoInvitationRepository extends InvitationRepository {

    toInvitationData(document) {
        if (!document) {
            return null;
        }

        const data = typeof document.toObject === 'function'
            ? document.toObject()
            : document;

        return new Invitation({
            id: data._id.toString(),
            userId: data.userId.toString(),
            email: data.email,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            status: data.status,

            createdBy: data.createdBy
                ? data.createdBy.toString()
                : null,

            createdByType: data.createdByType ??
                (data.createdBy
                    ? INVITATION_CREATOR_TYPE.ADMINISTRATOR
                    : INVITATION_CREATOR_TYPE.SYSTEM),

            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
            usedAt: data.usedAt ?? null,
            revokedAt: data.revokedAt ?? null,

            // Older invitations may not contain revokedBy.
            revokedBy: data.revokedBy
                ? data.revokedBy.toString()
                : null
        });
    }

    async create(invitation, session = null) {
        const document = new InvitationModel({
            _id: invitation.id,
            userId: invitation.userId,
            email: invitation.email,
            tokenHash: invitation.tokenHash,
            expiresAt: invitation.expiresAt,
            status: invitation.status,
            createdBy: invitation.createdBy,
            createdByType: invitation.createdByType,
            usedAt: invitation.usedAt,
            revokedAt: invitation.revokedAt,
            revokedBy: invitation.revokedBy
        });

        await document.save(
            session ? { session } : {}
        );

        return this.toInvitationData({
            ...document.toObject(),
            tokenHash: invitation.tokenHash
        });
    }

    async findById(id) {
        if (!isOpaqueId(id)) {
            return null;
        }

        const document = await InvitationModel
            .findById(id)
            .select('+tokenHash')
            .lean();

        return this.toInvitationData(document);
    }

    async findByTokenHash(tokenHash) {
        const document = await InvitationModel
            .findOne({ tokenHash })
            .select('+tokenHash')
            .lean();

        return this.toInvitationData(document);
    }

    async findPendingByUserId(userId) {
        const document = await InvitationModel
            .findOne({
                userId,
                status: INVITATION_STATUS.PENDING
            })
            .sort({ createdAt: -1 })
            .select('+tokenHash')
            .lean();

        return this.toInvitationData(document);
    }

    async findAll() {
        const documents = await InvitationModel
            .find()
            .sort({ createdAt: -1 })
            .select('+tokenHash')
            .lean();

        return documents.map(document =>
            this.toInvitationData(document)
        );
    }

    async revokePendingByUserId(
        userId,
        date = new Date(),
        session = null
    ) {
        const result = await InvitationModel.updateMany(
            {
                userId,
                status: INVITATION_STATUS.PENDING
            },
            {
                $set: {
                    status: INVITATION_STATUS.REVOKED,
                    revokedAt: date,
                    revokedBy: null,
                    updatedAt: date
                }
            },
            session ? { session } : {}
        );

        return result.modifiedCount;
    }

    // Conditional update: only one concurrent acceptance succeeds.
    async consumePendingByTokenHash(
        tokenHash,
        date = new Date(),
        session = null
    ) {
        let query = InvitationModel.findOneAndUpdate(
            {
                tokenHash,
                status: INVITATION_STATUS.PENDING,
                expiresAt: { $gt: date }
            },
            {
                $set: {
                    status: INVITATION_STATUS.USED,
                    usedAt: date,
                    updatedAt: date
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (session) {
            query = query.session(session);
        }

        const document = await query
            .select('+tokenHash')
            .lean();

        return this.toInvitationData(document);
    }

    async revokeById(
        id,
        date = new Date(),
        revokedBy = null
    ) {
        const result = await InvitationModel.updateOne(
            {
                _id: id,
                status: INVITATION_STATUS.PENDING
            },
            {
                $set: {
                    status: INVITATION_STATUS.REVOKED,
                    revokedAt: date,
                    revokedBy,
                    updatedAt: date
                }
            },
            {
                runValidators: true
            }
        );

        return result.modifiedCount === 1;
    }

    async expireById(id, date = new Date()) {
        const result = await InvitationModel.updateOne(
            {
                _id: id,
                status: INVITATION_STATUS.PENDING,
                expiresAt: { $lte: date }
            },
            {
                $set: {
                    status: INVITATION_STATUS.EXPIRED,
                    updatedAt: date
                }
            },
            {
                runValidators: true
            }
        );

        return result.modifiedCount === 1;
    }
}

module.exports = MongoInvitationRepository;
