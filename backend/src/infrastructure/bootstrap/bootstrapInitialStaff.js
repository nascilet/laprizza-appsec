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

const BOOTSTRAP_ID = 'initial-staff-v1';

async function bootstrapInitialStaff() {
    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {
            const existingStaff = await UserModel
                .findOne({
                    roles: ROLES.STAFF
                })
                .session(session)
                .lean();

            if (existingStaff) {
                return;
            }

            const name =
                process.env.BOOTSTRAP_STAFF_NAME?.trim();

            const email =
                process.env.BOOTSTRAP_STAFF_EMAIL
                    ?.trim()
                    .toLowerCase();

            const password =
                process.env.BOOTSTRAP_STAFF_PASSWORD;

            if (!name) {
                throw new Error(
                    'BOOTSTRAP_STAFF_NAME is required.'
                );
            }

            if (
                !email ||
                !isEmailShape(email)
            ) {
                throw new Error(
                    'BOOTSTRAP_STAFF_EMAIL must be ' +
                    'a valid email address.'
                );
            }

            if (
                typeof password !== 'string' ||
                password.length < 12
            ) {
                throw new Error(
                    'BOOTSTRAP_STAFF_PASSWORD must ' +
                    'contain at least 12 characters.'
                );
            }

            const existingEmail = await UserModel
                .findOne({ email })
                .session(session)
                .lean();

            if (existingEmail) {
                throw new Error(
                    'The initial Staff email is ' +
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

            const staff = new User({
                id,
                name,
                email,
                passwordHash,
                roles: [ROLES.STAFF],
                active: true,
                activatedAt: now,
                createdAt: now,
                updatedAt: now
            });

            await UserModel.create(
                [{
                    _id: staff.id,
                    name: staff.name,
                    email: staff.email,
                    passwordHash: staff.passwordHash,
                    roles: staff.roles,
                    active: staff.active,
                    activatedAt: staff.activatedAt,
                    createdAt: staff.createdAt,
                    updatedAt: staff.updatedAt
                }],
                { session }
            );
        }
    );
}

module.exports = bootstrapInitialStaff;