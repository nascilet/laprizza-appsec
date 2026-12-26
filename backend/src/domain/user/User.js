const { isEmailShape } = require('../shared/text');
const DomainValidationError = require('../errors/DomainValidationError');
const { isValidRole } = require('./Role');

class User {
    constructor({
        id,
        name,
        email,
        passwordHash = null,
        externalOnly = false,
        roles,
        active,
        activatedAt = null,
        createdAt = new Date(),
        updatedAt = new Date()
    }) {
        if (typeof id !== 'string' || !id.trim()) {
            throw new DomainValidationError('O User tem de ter um identificador.');
        }

        if (typeof name !== 'string' || !name.trim()) {
            throw new DomainValidationError('O nome do utilizador é obrigatório.');
        }

        if (typeof email !== 'string' || !email.trim()) {
            throw new DomainValidationError('O email é obrigatório.');
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (!isEmailShape(normalizedEmail)) {
            throw new DomainValidationError('O email é inválido.');
        }

        // Accounts from an external provider (AA02) authenticate there, so they have
        // no local password.
        if (typeof externalOnly !== 'boolean') {
            throw new DomainValidationError('O indicador de conta externa tem de ser booleano.');
        }

        if (externalOnly) {
            if (passwordHash !== null && passwordHash !== undefined) {
                throw new DomainValidationError(
                    'Uma conta externa não pode ter password local.'
                );
            }
        } else if (
            typeof passwordHash !== 'string' ||
            !passwordHash.trim()
        ) {
            throw new DomainValidationError('O passwordHash é obrigatório.');
        }

        if (!Array.isArray(roles)) {
            throw new DomainValidationError('As roles têm de ser fornecidas num array.');
        }

        if (!roles.every(role => isValidRole(role))) {
            throw new DomainValidationError('O User contém uma role inválida.');
        }

        if (new Set(roles).size !== roles.length) {
            throw new DomainValidationError('O User não pode ter roles duplicadas.');
        }

        if (typeof active !== 'boolean') {
            throw new DomainValidationError('O estado active tem de ser booleano.');
        }

        if (
            activatedAt !== null &&
            (!(activatedAt instanceof Date) ||
                Number.isNaN(activatedAt.getTime()))
        ) {
            throw new DomainValidationError('A data de ativação é inválida.');
        }

        if (active && activatedAt === null) {
            throw new DomainValidationError(
                'Uma conta ativa tem de possuir uma data de ativação.'
            );
        }

        if (
            !(createdAt instanceof Date) ||
            Number.isNaN(createdAt.getTime())
        ) {
            throw new DomainValidationError('A data de criação é inválida.');
        }

        if (
            !(updatedAt instanceof Date) ||
            Number.isNaN(updatedAt.getTime())
        ) {
            throw new DomainValidationError('A data de atualização é inválida.');
        }

        if (updatedAt < createdAt) {
            throw new DomainValidationError(
                'A data de atualização não pode ser anterior à criação.'
            );
        }

        this.id = id.trim();
        this.name = name.trim();
        this.email = normalizedEmail;
        this.passwordHash = externalOnly ? null : passwordHash;
        this.externalOnly = externalOnly;
        this.roles = [...roles];
        this.active = active;
        this.activatedAt = activatedAt ? new Date(activatedAt) : null;
        this.createdAt = new Date(createdAt);
        this.updatedAt = new Date(updatedAt);
    }

    // The rule of a user's name, at registration and when it changes.
    static normalizeName(name) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new DomainValidationError('O nome do utilizador é obrigatório.');
        }

        return name.trim();
    }

    // The person changes the name they go by; the email, which identifies the
    // account, never changes here.
    rename(name, date = new Date()) {
        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de alteração é inválida.');
        }

        this.name = User.normalizeName(name);
        this.updatedAt = new Date(date);
    }

    activate(date = new Date()) {
        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de ativação é inválida.');
        }

        this.active = true;

        if (this.activatedAt === null) {
            this.activatedAt = new Date(date);
        }

        this.updatedAt = new Date(date);
    }

    deactivate(date = new Date()) {
        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de desativação é inválida.');
        }

        this.active = false;
        this.updatedAt = new Date(date);
    }

    updateRoles(newRoles, date = new Date()) {
        if (!Array.isArray(newRoles)) {
            throw new DomainValidationError('As roles têm de ser fornecidas num array.');
        }

        if (!newRoles.every(role => isValidRole(role))) {
            throw new DomainValidationError('O User contém uma role inválida.');
        }

        if (new Set(newRoles).size !== newRoles.length) {
            throw new DomainValidationError('O User não pode ter roles duplicadas.');
        }

        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de atualização é inválida.');
        }

        this.roles = [...newRoles];
        this.updatedAt = new Date(date);
    }

    addRole(role, date = new Date()) {
        if (!isValidRole(role)) {
            throw new DomainValidationError('A role indicada é inválida.');
        }

        if (this.roles.includes(role)) {
            return;
        }

        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de atualização é inválida.');
        }

        this.roles.push(role);
        this.updatedAt = new Date(date);
    }

    removeRole(role, date = new Date()) {
        if (!isValidRole(role)) {
            throw new DomainValidationError('A role indicada é inválida.');
        }

        if (!this.roles.includes(role)) {
            return;
        }

        if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
            throw new DomainValidationError('A data de atualização é inválida.');
        }

        this.roles = this.roles.filter(
            existingRole => existingRole !== role
        );

        this.updatedAt = new Date(date);
    }

    hasRole(role) {
        return this.roles.includes(role);
    }
}

module.exports = User;
