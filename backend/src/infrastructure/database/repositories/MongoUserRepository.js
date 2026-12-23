const UserRepository = require('../../../application/user/UserRepository');
const UserModel = require('../models/UserModel');

const { withDuplicateKeyAsConflict } = require('../duplicateKey');

class MongoUserRepository extends UserRepository {

    toUserData(user) {
        if (!user) {
            return null;
        }

        return {
            id: (user._id ?? user.id).toString(),
            name: user.name,
            email: user.email,
            ...(user.passwordHash !== undefined && {
                passwordHash: user.passwordHash
            }),
            roles: [...user.roles],
            active: user.active,
            externalOnly: user.externalOnly === true,
            activatedAt: user.activatedAt ?? null,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        };
    }

    async findById(id) {
        const user = await UserModel.findById(id)
            .select('_id name email roles active externalOnly activatedAt createdAt updatedAt')
            .lean();

        return this.toUserData(user);
    }

    async findByEmail(email) {
        const user = await UserModel.findOne({ email })
            .select('_id name email roles active externalOnly activatedAt createdAt updatedAt')
            .lean();

        return this.toUserData(user);
    }

    async findByEmailWithPassword(email) {
        const user = await UserModel.findOne({ email })
            .select('+passwordHash')
            .lean();

        return this.toUserData(user);
    }

    async create(userData, transaction = null) {
        const [user] = await withDuplicateKeyAsConflict(
            () => UserModel.create(
                [{
                    _id: userData.id,
                    name: userData.name,
                    email: userData.email,
                    ...(userData.externalOnly
                        ? { externalOnly: true }
                        : { passwordHash: userData.passwordHash }),
                    roles: userData.roles,
                    active: userData.active,
                    activatedAt: userData.activatedAt ?? null
                }],
                { session: transaction }
            ),
            'Já existe um utilizador com este email.'
        );

        return this.toUserData(user);
    }

    async findAll() {
        const users = await UserModel.find()
            .select('_id name email roles active externalOnly activatedAt createdAt updatedAt')
            .sort({ createdAt: -1 })
            .lean();

        return users.map(user => this.toUserData(user));
    }

    async countActiveUsersWithRoleExcept(userId, role) {
        return UserModel.countDocuments({
            _id: { $ne: userId },
            active: true,
            roles: role
        });
    }

    async updateRoles(id, roles, session = null) {
        const query = UserModel.findById(id);

        if (session) {
            query.session(session);
        }

        const user = await query;

        if (!user) {
            return null;
        }

        user.roles = roles;

        await user.save({ session });

        return this.toUserData(user);
    }


    async updateName(id, name, session = null) {
        const query = UserModel.findById(id);

        if (session) {
            query.session(session);
        }

        const user = await query;

        if (!user) {
            return null;
        }

        user.name = name;

        await user.save(session ? { session } : {});

        return this.toUserData(user);
    }

    async updateStatus(id, active, session = null) {
        const query = UserModel.findById(id);

        if (session) {
            query.session(session);
        }

        const user = await query;

        if (!user) {
            return null;
        }

        user.active = active;

        if (active && !user.activatedAt) {
            user.activatedAt = new Date();
        }

        await user.save(
            session ? { session } : {}
        );

        return this.toUserData(user);
    }

    // AA07: the password is stored in the same operation, so activation and
    // password are never inconsistent.
    async activateIfInactive(userId, date, session = null, { passwordHash = null } = {}) {
        const query = UserModel.findOne({
            _id: userId,
            active: false
        });

        if (session) {
            query.session(session);
        }

        const user = await query;

        if (!user) {
            return null;
        }

        user.active = true;

        if (passwordHash) {
            user.passwordHash = passwordHash;
        }

        if (!user.activatedAt) {
            user.activatedAt = date;
        }

        await user.save(session ? { session } : {});

        return this.toUserData(user);
    }

    // AA01: só altera contas ativas; devolve null se a conta deixou de existir ou foi desativada entretanto.
    async updatePasswordIfActive(userId, passwordHash, session = null) {
        const query = UserModel.findOneAndUpdate(
            { _id: userId, active: true },
            { $set: { passwordHash } },
            { returnDocument: 'after' }
        );

        if (session) {
            query.session(session);
        }

        const user = await query.lean();

        return this.toUserData(user);
    }

}

module.exports = MongoUserRepository;