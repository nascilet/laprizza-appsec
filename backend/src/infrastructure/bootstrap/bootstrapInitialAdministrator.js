'use strict';

const { isEmailShape } = require('../../domain/shared/text');

const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

const User = require('../../domain/user/User');
const { ROLES } = require('../../domain/user/Role');

const UserModel = require(
    '../database/models/UserModel'
);

const BootstrapRunner = require(
    './BootstrapRunner'
);

const BOOTSTRAP_ID = 'initial-administrator-v1';

async function bootstrapInitialAdministrator() {
    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {
            const existingAdministrator = await UserModel
                .findOne({
                    roles: ROLES.ADMINISTRATOR
                })
                .session(session)
                .lean();

            if (existingAdministrator) {
                return;
            }

            const name =
                process.env.BOOTSTRAP_ADMINISTRATOR_NAME?.trim();

            const email =
                process.env.BOOTSTRAP_ADMINISTRATOR_EMAIL
                    ?.trim()
                    .toLowerCase();

            const password =
                process.env.BOOTSTRAP_ADMINISTRATOR_PASSWORD;

            if (!name) {
                throw new Error(
                    'BOOTSTRAP_ADMINISTRATOR_NAME is required.'
                );
            }

            if (
                !email ||
                !isEmailShape(email)
            ) {
                throw new Error(
                    'BOOTSTRAP_ADMINISTRATOR_EMAIL must be ' +
                    'a valid email address.'
                );
            }

            if (
                typeof password !== 'string' ||
                password.length < 12
            ) {
                throw new Error(
                    'BOOTSTRAP_ADMINISTRATOR_PASSWORD must ' +
                    'contain at least 12 characters.'
                );
            }

            const existingEmail = await UserModel
                .findOne({ email })
                .session(session)
                .lean();

            if (existingEmail) {
                throw new Error(
                    'The initial Administrator email is ' +
                    'already registered.'
                );
            }

            const id =
                randomUUID();

            const passwordHash = await bcrypt.hash(
                password,
                12
            );

            const now = new Date();

            const administrator = new User({
                id,
                name,
                email,
                passwordHash,
                roles: [ROLES.ADMINISTRATOR],
                active: true,
                activatedAt: now,
                createdAt: now,
                updatedAt: now
            });

            await UserModel.create(
                [{
                    _id: administrator.id,
                    name: administrator.name,
                    email: administrator.email,
                    passwordHash: administrator.passwordHash,
                    roles: administrator.roles,
                    active: administrator.active,
                    activatedAt: administrator.activatedAt,
                    createdAt: administrator.createdAt,
                    updatedAt: administrator.updatedAt
                }],
                { session }
            );
        }
    );
}

module.exports = bootstrapInitialAdministrator;
