'use strict';

const { isEmailShape } = require('../../domain/shared/text');

const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

const User = require('../../domain/user/User');
const { ROLES } = require('../../domain/user/Role');

const UserModel = require('../database/models/UserModel');
const BootstrapRunner = require('./BootstrapRunner');

const BOOTSTRAP_ID = 'initial-manager-v1';

async function bootstrapInitialManager() {
    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {

            const name = process.env.BOOTSTRAP_MANAGER_NAME?.trim();

            const email = process.env.BOOTSTRAP_MANAGER_EMAIL
                ?.trim()
                .toLowerCase();

            const password = process.env.BOOTSTRAP_MANAGER_PASSWORD;

            if (!name) {
                throw new Error('BOOTSTRAP_MANAGER_NAME is required.');
            }

            if (!email || !isEmailShape(email)) {
                throw new Error('BOOTSTRAP_MANAGER_EMAIL must be a valid email address.');
            }

            if (typeof password !== 'string' || password.length < 12) {
                throw new Error('BOOTSTRAP_MANAGER_PASSWORD must contain at least 12 characters.');
            }

            const existingUser = await UserModel
                .findOne({ email })
                .session(session)
                .lean();

            if (existingUser) {
                if (!existingUser.roles.includes(ROLES.MANAGER)) {
                    throw new Error(
                        'The bootstrap Manager email is already used by another account.'
                    );
                }

                return;
            }

            const id = randomUUID();

            const passwordHash = await bcrypt.hash(password, 12);

            const now = new Date();

            const manager = new User({
                id,
                name,
                email,
                passwordHash,
                roles: [ROLES.MANAGER],
                active: true,
                activatedAt: now,
                createdAt: now,
                updatedAt: now
            });

            await UserModel.create(
                [{
                    _id: manager.id,
                    name: manager.name,
                    email: manager.email,
                    passwordHash: manager.passwordHash,
                    roles: manager.roles,
                    active: manager.active,
                    activatedAt: manager.activatedAt
                }],
                { session }
            );
        }
    );
}

module.exports = bootstrapInitialManager;
